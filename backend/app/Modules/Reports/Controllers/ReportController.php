<?php

namespace App\Modules\Reports\Controllers;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class ReportController extends Controller
{
    private function cols(array $defs): array
    {
        return array_map(fn ($d) => ['key' => $d[0], 'label' => $d[1], 'sum' => $d[2] ?? false], $defs);
    }

    public function __invoke(Request $request, string $category)
    {
        $module = ['equipment' => 'assets', 'inspections' => 'assets', 'labs' => 'labs', 'repairs' => 'repairs', 'speed' => 'speed_logs', 'events' => 'events'][$category] ?? abort(404);
        abort_unless($request->user()->hasPermission("$module.view"), 403);

        $f = $request->validate([
            'from' => 'nullable|date',
            'to' => 'nullable|date',
            'floor' => 'nullable|string|max:100',
            'lab' => 'nullable|in:LAB1,LAB2',
            'requester_type' => 'nullable|in:staff,lecturer,student',
            'status' => 'nullable|string|max:20',
            'q' => 'nullable|string|max:100',
        ]);

        $db = fn (string $table) => DB::table($table);
        $range = fn ($query, string $column) => $query
            ->when($f['from'] ?? null, fn ($q, $v) => $q->whereDate($column, '>=', $v))
            ->when($f['to'] ?? null, fn ($q, $v) => $q->whereDate($column, '<=', $v));
        $is = fn ($query, string $key, string $column) => $query->when($f[$key] ?? null, fn ($q, $v) => $q->where($column, $v));
        $like = fn ($query, array $columns) => $query->when($f['q'] ?? null, fn ($q, $v) => $q->where(function ($w) use ($columns, $v) {
            foreach ($columns as $c) {
                $w->orWhere($c, 'like', "%$v%");
            }
        }));

        [$columns, $query] = match ($category) {
            'equipment' => [
                $this->cols([['floor', 'Floor'], ['name', 'Name'], ['total', 'Total', true], ['working', 'Working', true], ['repairable', 'Repairable', true], ['unrepairable', 'Unrepairable', true]]),
                $like($is($db('equipment'), 'floor', 'floor'), ['name', 'note'])->orderBy('id')
                    ->selectRaw('floor, name, qty_total as total, (qty_total - qty_repairable - qty_broken) as working, qty_repairable as repairable, qty_broken as unrepairable'),
            ],
            'inspections' => [
                $this->cols([['date', 'Date'], ['floor', 'Floor'], ['name', 'Name'], ['inspector', 'Inspector'], ['working', 'Working', true], ['repairable', 'Repairable', true], ['unrepairable', 'Unrepairable', true], ['note', 'Note']]),
                $range($is($db('inspections as i')->join('equipment as e', 'e.id', '=', 'i.equipment_id')->join('users as u', 'u.id', '=', 'i.user_id'), 'floor', 'e.floor'), 'i.inspected_at')
                    ->orderByDesc('i.id')
                    ->selectRaw('i.inspected_at as date, e.floor, e.name, u.name as inspector, i.qty_working as working, i.qty_repairable as repairable, i.qty_unrepairable as unrepairable, i.note'),
            ],
            'labs' => [
                $this->cols([['lab', 'Lab'], ['item', 'Item'], ['total', 'Total', true], ['working', 'Working', true], ['broken', 'Broken', true]]),
                $is($db('lab_items'), 'lab', 'lab')->orderBy('lab')->orderBy('item')
                    ->selectRaw('lab, item, qty_total as total, (qty_total - qty_broken) as working, qty_broken as broken'),
            ],
            'repairs' => [
                $this->cols([['id', '#'], ['type', 'Type'], ['name', 'Name'], ['item', 'Item'], ['issue', 'Issue'], ['received_at', 'Received'], ['status', 'Status'], ['completed_at', 'Completed'], ['returned_at', 'Returned']]),
                $like($is($is($range($db('repair_tickets'), 'received_at'), 'requester_type', 'requester_type'), 'status', 'status'), ['requester_name', 'item_name'])
                    ->orderByDesc('id')
                    ->selectRaw('id, requester_type as type, requester_name as name, item_name as item, issue, received_at, status, completed_at, returned_at'),
            ],
            'speed' => [
                $this->cols([['floor', 'Floor'], ['download', 'Download'], ['upload', 'Upload'], ['ping', 'Ping'], ['measured_at', 'Measured at'], ['note', 'Note']]),
                $range($is($db('speed_logs'), 'floor', 'floor'), 'measured_at')->orderByDesc('measured_at')
                    ->selectRaw('floor, download_mbps as download, upload_mbps as upload, ping_ms as ping, measured_at, note'),
            ],
            'events' => [
                $this->cols([['title', 'Title'], ['event_date', 'Event date'], ['due_date', 'Poster deadline'], ['status', 'Status'], ['note', 'Note']]),
                $like($is($range($db('events'), 'due_date'), 'status', 'status'), ['title', 'note'])->orderBy('due_date')
                    ->selectRaw('title, event_date, due_date, status, note'),
            ],
        };

        return response()->json([
            'category' => $category,
            'columns' => $columns,
            'rows' => $query->get(),
            'options' => ['floors' => $db('equipment')->groupBy('floor')->orderByRaw('MIN(id)')->pluck('floor')],
        ]);
    }
}