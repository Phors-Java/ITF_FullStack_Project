<?php

namespace App\Modules\Reports\Controllers;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class DashboardController extends Controller
{
    public function __invoke(Request $request)
    {
        $tz = 'Asia/Phnom_Penh';

        $e = DB::table('equipment')->selectRaw('COALESCE(SUM(qty_total),0) total, COALESCE(SUM(qty_repairable),0) repairable, COALESCE(SUM(qty_broken),0) unrepairable')->first();
        $equipment = ['total' => (int) $e->total, 'repairable' => (int) $e->repairable, 'unrepairable' => (int) $e->unrepairable];
        $equipment['working'] = $equipment['total'] - $equipment['repairable'] - $equipment['unrepairable'];

        $floors = DB::table('equipment')
            ->selectRaw('floor, SUM(qty_total) as total, SUM(qty_repairable + qty_broken) as broken')
            ->groupBy('floor')->orderByRaw('MIN(id)')->get()
            ->map(fn ($r) => ['floor' => $r->floor, 'total' => (int) $r->total, 'broken' => (int) $r->broken]);

        $speed = DB::table('speed_logs as s')
            ->joinSub(DB::table('speed_logs')->selectRaw('MAX(id) as id')->groupBy('floor'), 'm', 'm.id', '=', 's.id')
            ->select('s.floor', 's.download_mbps', 's.upload_mbps', 's.ping_ms', 's.measured_at')->get();

        return [
            'equipment' => $equipment,
            'floors' => $floors,
            'labs' => DB::table('lab_items')->selectRaw('lab, item, qty_total as total, qty_broken as broken')->orderBy('lab')->orderBy('item')->get(),
            'repairs' => [
                'by_group' => DB::table('repair_tickets')->selectRaw('requester_type, status, COUNT(*) as total')->groupBy('requester_type', 'status')->get(),
                'pending' => DB::table('repair_tickets')->where('status', 'pending')->count(),
                'awaiting_pickup' => DB::table('repair_tickets')->where('requester_type', 'student')->where('status', 'completed')->whereNull('returned_at')->count(),
            ],
            'speed' => $speed,
            'deadlines' => DB::table('events')->where('status', '!=', 'done')
                ->whereDate('due_date', '<=', now($tz)->addDays(14)->toDateString())
                ->orderBy('due_date')->limit(8)->get(['title', 'due_date', 'status']),
            'activity' => $request->user()->hasRole('admin')
                ? DB::table('audit_logs as a')->leftJoin('users as u', 'u.id', '=', 'a.user_id')->orderByDesc('a.id')->limit(8)->get(['a.action', 'a.created_at', 'u.name as user'])->map(function ($a) { $a->created_at = \Illuminate\Support\Carbon::parse($a->created_at)->toIso8601String(); return $a; })
                : [],
            'today' => now($tz)->toDateString(),
        ];
    }
}