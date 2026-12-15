<?php

namespace App\Modules\Notifications\Controllers;

use App\Http\Controllers\Controller;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class NotificationController extends Controller
{
    public function index(Request $request)
    {
        $user = $request->user();
        $tz = 'Asia/Phnom_Penh';
        $today = now($tz)->startOfDay();
        $readAt = $user->notifications_read_at ? Carbon::parse($user->notifications_read_at) : null;
        $items = [];

        $events = DB::table('events')->where('status', '!=', 'done')
            ->whereDate('due_date', '<=', $today->copy()->addDays(3)->toDateString())
            ->orderBy('due_date')->get();
        foreach ($events as $e) {
            $days = (int) $today->diffInDays(Carbon::parse($e->due_date, $tz)->startOfDay(), false);
            $items[] = [
                'id' => "deadline-{$e->id}",
                'type' => $days < 0 ? 'deadline_overdue' : 'deadline',
                'data' => ['title' => $e->title, 'due_date' => $e->due_date, 'days' => $days],
                'at' => $today->toIso8601String(),
                'unread' => ! $readAt || $readAt->lt($today),
            ];
        }

        $stored = DB::table('app_notifications as n')->leftJoin('users as u', 'u.id', '=', 'n.user_id')
            ->select('n.*', 'u.name as actor')->orderByDesc('n.id')->limit(30)->get();
        foreach ($stored as $n) {
            $created = Carbon::parse($n->created_at);
            $items[] = [
                'id' => "n-{$n->id}",
                'type' => $n->type,
                'data' => (json_decode($n->data, true) ?: []) + ['actor' => $n->actor],
                'at' => $created->toIso8601String(),
                'unread' => (int) $n->user_id !== $user->id && (! $readAt || $created->gt($readAt)),
            ];
        }

        return ['unread' => collect($items)->where('unread', true)->count(), 'items' => $items];
    }

    public function markRead(Request $request)
    {
        $request->user()->forceFill(['notifications_read_at' => now()])->save();

        return ['message' => 'Marked as read'];
    }
}