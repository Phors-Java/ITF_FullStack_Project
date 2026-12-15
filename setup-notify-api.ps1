if (-not (Test-Path "backend/artisan")) { Write-Error "Run inside MSM"; exit 1 }

function Read-File($path) { [IO.File]::ReadAllText((Join-Path (Get-Location).Path $path)) }
function Save-File($path, $text) {
    $full = Join-Path (Get-Location).Path $path
    New-Item -ItemType Directory -Force -Path (Split-Path $full) | Out-Null
    [IO.File]::WriteAllText($full, $text, (New-Object Text.UTF8Encoding $false))
    Write-Host "Saved $path"
}

Save-File "backend/database/migrations/2030_01_09_000000_create_notifications.php" @'
<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('app_notifications', function (Blueprint $t) {
            $t->id();
            $t->string('type');
            $t->unsignedBigInteger('user_id')->nullable();
            $t->json('data');
            $t->timestamp('created_at')->useCurrent();
        });

        if (! Schema::hasColumn('users', 'notifications_read_at')) {
            Schema::table('users', fn (Blueprint $t) => $t->timestamp('notifications_read_at')->nullable());
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('app_notifications');
        if (Schema::hasColumn('users', 'notifications_read_at')) {
            Schema::table('users', fn (Blueprint $t) => $t->dropColumn('notifications_read_at'));
        }
    }
};
'@

Save-File "backend/app/Modules/Notifications/Services/Notifier.php" @'
<?php

namespace App\Modules\Notifications\Services;

use Illuminate\Support\Facades\DB;

class Notifier
{
    private static function push(string $type, ?int $userId, array $data): void
    {
        DB::table('app_notifications')->insert([
            'type' => $type,
            'user_id' => $userId,
            'data' => json_encode($data, JSON_UNESCAPED_UNICODE),
            'created_at' => now(),
        ]);
    }

    private static function brokenOf(array $row): int
    {
        return (int) ($row['qty_repairable'] ?? 0) + (int) ($row['qty_broken'] ?? 0);
    }

    private static function brokenAlert(string $type, ?int $userId, array $data, int $before, int $after): void
    {
        if ($after > $before) {
            self::push($type, $userId, $data + ['broken' => $after, 'increase' => $after - $before]);
        }
    }

    public static function fromAudit(string $action, ?int $userId, ?array $old, ?array $new): void
    {
        $old ??= [];
        $new ??= [];

        switch ($action) {
            case 'events_created':
            case 'events_updated':
                self::push($action === 'events_created' ? 'event_created' : 'event_updated', $userId, [
                    'title' => $new['title'] ?? '',
                    'due_date' => $new['due_date'] ?? null,
                ]);
                break;

            case 'equipment_created':
            case 'equipment_updated':
                $data = ['floor' => $new['floor'] ?? $old['floor'] ?? '', 'name' => $new['name'] ?? $old['name'] ?? '', 'total' => $new['qty_total'] ?? null];
                self::push($action === 'equipment_created' ? 'inventory_added' : 'inventory_updated', $userId, $data);
                self::brokenAlert('inventory_broken', $userId, $data, self::brokenOf($old), self::brokenOf($new));
                break;

            case 'inspection_recorded':
                $data = ['floor' => $old['floor'] ?? '', 'name' => $old['name'] ?? '', 'total' => $old['qty_total'] ?? null];
                self::push('inventory_inspected', $userId, $data);
                self::brokenAlert('inventory_broken', $userId, $data, self::brokenOf($old), (int) ($new['qty_repairable'] ?? 0) + (int) ($new['qty_unrepairable'] ?? 0));
                break;

            case 'labs_created':
            case 'labs_updated':
                $data = ['lab' => $new['lab'] ?? $old['lab'] ?? '', 'item' => $new['item'] ?? $old['item'] ?? '', 'total' => $new['qty_total'] ?? null];
                self::push($action === 'labs_created' ? 'lab_added' : 'lab_updated', $userId, $data);
                self::brokenAlert('lab_broken', $userId, $data, (int) ($old['qty_broken'] ?? 0), (int) ($new['qty_broken'] ?? 0));
                break;
        }
    }
}
'@

Save-File "backend/app/Models/AuditLog.php" @'
<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class AuditLog extends Model
{
    public $timestamps = false;
    protected $guarded = [];
    protected $casts = ['old_values' => 'array', 'new_values' => 'array'];

    public static function record(string $action, ?int $userId, ?Model $target = null, ?array $old = null, ?array $new = null): void
    {
        static::create([
            'user_id' => $userId,
            'action' => $action,
            'target_type' => $target ? class_basename($target) : null,
            'target_id' => $target?->getKey(),
            'old_values' => $old,
            'new_values' => $new,
            'ip' => request()->ip(),
            'user_agent' => request()->userAgent(),
        ]);

        try {
            \App\Modules\Notifications\Services\Notifier::fromAudit($action, $userId, $old, $new);
        } catch (\Throwable $e) {
            report($e);
        }
    }
}
'@

Save-File "backend/app/Modules/Notifications/Controllers/NotificationController.php" @'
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
'@

Save-File "backend/app/Modules/Users/Controllers/ProfileController.php" @'
<?php

namespace App\Modules\Users\Controllers;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Permission;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class ProfileController extends Controller
{
    public function show(Request $request)
    {
        $user = $request->user();
        $isAdmin = $user->hasRole('admin');
        $permissions = $isAdmin
            ? Permission::orderBy('name')->pluck('name')
            : DB::table('permissions as p')
                ->join('permission_role as pr', 'pr.permission_id', '=', 'p.id')
                ->join('role_user as ru', 'ru.role_id', '=', 'pr.role_id')
                ->where('ru.user_id', $user->id)->distinct()->orderBy('p.name')->pluck('p.name');

        return [
            'id' => $user->id,
            'name' => $user->name,
            'email' => $user->email,
            'created_at' => $user->created_at,
            'roles' => $user->roles()->get(['roles.id', 'roles.name']),
            'permissions' => $permissions,
            'is_admin' => $isAdmin,
            'last_login' => DB::table('audit_logs')->where('user_id', $user->id)->where('action', 'login')
                ->orderByDesc('id')->skip(1)->limit(1)->value('created_at'),
        ];
    }

    public function update(Request $request)
    {
        $data = $request->validate(['name' => 'required|string|max:255']);
        $old = ['name' => $request->user()->name];
        $request->user()->forceFill($data)->save();
        AuditLog::record('profile_updated', $request->user()->id, $request->user(), $old, $data);

        return ['message' => 'Profile updated'];
    }
}
'@

Save-File "backend/app/Modules/Reports/Controllers/DashboardController.php" @'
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
                ? DB::table('audit_logs as a')->leftJoin('users as u', 'u.id', '=', 'a.user_id')->orderByDesc('a.id')->limit(8)->get(['a.action', 'a.created_at', 'u.name as user'])
                : [],
            'today' => now($tz)->toDateString(),
        ];
    }
}
'@

Save-File "backend/app/Modules/Reports/Controllers/ReportController.php" @'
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
'@

$routes = Read-File "backend/routes/api.php"
if (-not $routes.Contains("v1/dashboard")) {
    $routes += @'

Route::middleware(['auth:sanctum', \App\Http\Middleware\EnsureUserIsActive::class])->group(function () {
    Route::get('v1/profile', [\App\Modules\Users\Controllers\ProfileController::class, 'show']);
    Route::patch('v1/profile', [\App\Modules\Users\Controllers\ProfileController::class, 'update']);
    Route::get('v1/dashboard', \App\Modules\Reports\Controllers\DashboardController::class);
    Route::get('v1/notifications', [\App\Modules\Notifications\Controllers\NotificationController::class, 'index']);
    Route::post('v1/notifications/read', [\App\Modules\Notifications\Controllers\NotificationController::class, 'markRead']);
    Route::get('v1/report/{category}', \App\Modules\Reports\Controllers\ReportController::class);
});
'@
    Save-File "backend/routes/api.php" $routes
}

Push-Location backend
php artisan migrate
Pop-Location