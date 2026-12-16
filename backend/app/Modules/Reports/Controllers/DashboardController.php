<?php

namespace App\Modules\Reports\Controllers;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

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

        $speedTrend = DB::table('speed_logs')->orderByDesc('measured_at')->limit(40)
            ->get(['floor', 'download_mbps', 'upload_mbps', 'ping_ms', 'measured_at'])->reverse()->values();

        $months = collect(range(5, 0))->map(fn ($i) => now($tz)->startOfMonth()->subMonths($i)->format('Y-m'));
        $monthRows = DB::table('repair_tickets')
            ->where('received_at', '>=', now($tz)->startOfMonth()->subMonths(5)->toDateString())
            ->selectRaw("DATE_FORMAT(received_at, '%Y-%m') as month, COUNT(*) as total, SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as completed")
            ->groupBy('month')->get()->keyBy('month');
        $repairsTrend = $months->map(fn ($m) => [
            'month' => $m,
            'total' => (int) ($monthRows[$m]->total ?? 0),
            'completed' => (int) ($monthRows[$m]->completed ?? 0),
        ])->values();

        $inventory = ['items' => 0, 'low' => 0, 'value' => 0, 'by_category' => []];
        if (Schema::hasTable('inventory_items')) {
            $sum = DB::table('inventory_items')->selectRaw("COUNT(*) as items, COALESCE(SUM((quantity + qty_in) * price), 0) as value, COALESCE(SUM(CASE WHEN status IN ('low', 'out') OR (quantity + qty_in - qty_out) <= 0 THEN 1 ELSE 0 END), 0) as low")->first();
            $inventory = [
                'items' => (int) $sum->items,
                'low' => (int) $sum->low,
                'value' => round((float) $sum->value, 2),
                'by_category' => DB::table('inventory_items')
                    ->selectRaw('category, SUM(quantity + qty_in - qty_out) as remaining, SUM((quantity + qty_in) * price) as value')
                    ->groupBy('category')->orderByDesc('value')->limit(8)->get()
                    ->map(fn ($r) => ['category' => $r->category, 'remaining' => (int) $r->remaining, 'value' => round((float) $r->value, 2)])->values(),
            ];
        }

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
            'speed_trend' => $speedTrend,
            'repairs_trend' => $repairsTrend,
            'inventory' => $inventory,
            'deadlines' => DB::table('events')->where('status', '!=', 'done')
                ->whereDate('due_date', '<=', now($tz)->addDays(14)->toDateString())
                ->orderBy('due_date')->limit(8)->get(['title', 'due_date', 'status']),
            'activity' => $request->user()->hasRole('admin')
                ? DB::table('audit_logs as a')->leftJoin('users as u', 'u.id', '=', 'a.user_id')->orderByDesc('a.id')->limit(8)
                    ->get(['a.action', 'a.created_at', 'u.name as user'])
                    ->map(function ($a) {
                        $a->created_at = Carbon::parse($a->created_at)->toIso8601String();

                        return $a;
                    })->values()
                : [],
            'today' => now($tz)->toDateString(),
        ];
    }
}