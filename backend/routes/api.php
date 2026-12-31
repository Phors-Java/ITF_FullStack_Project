<?php

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use App\Http\Middleware\EnsureUserIsActive;
use App\Modules\Auth\Controllers\AuthController;
use App\Modules\Monthly\Controllers\MonthlyController;

/*
|--------------------------------------------------------------------------
| User
|--------------------------------------------------------------------------
*/

Route::get('/user', function (Request $request) {
    return $request->user();
})->middleware('auth:sanctum');

/*
|--------------------------------------------------------------------------
| Authentication
|--------------------------------------------------------------------------
*/

Route::prefix('v1/auth')->group(function () {
    $auth = AuthController::class;

    Route::post('login', [$auth, 'login'])->middleware('throttle:5,1');

    Route::middleware(['auth:sanctum', EnsureUserIsActive::class])->group(function () use ($auth) {
        Route::post('logout', [$auth, 'logout']);
        Route::get('me', fn (Request $r) => $r->user()->load('roles'));
    });
});

/*
|--------------------------------------------------------------------------
| Users
|--------------------------------------------------------------------------
*/

Route::prefix('v1')->middleware(['auth:sanctum', EnsureUserIsActive::class])->group(function () {
    Route::get('users', [\App\Modules\Users\Controllers\UserController::class, 'index']);
    Route::patch('users/{user}/active', [\App\Modules\Users\Controllers\UserController::class, 'setActive']);
});

/*
|--------------------------------------------------------------------------
| Audit Logs
|--------------------------------------------------------------------------
*/


/*
|--------------------------------------------------------------------------
| Audit Logs
|--------------------------------------------------------------------------
*/

Route::get('v1/audit-logs', function (Request $r) {
    abort_unless($r->user()->hasRole('admin'), 403);

    $query = \App\Models\AuditLog::query()
        ->leftJoin('users', 'users.id', '=', 'audit_logs.user_id')
        ->select('audit_logs.*', 'users.name as user_name');

    // Search by user, IP, action, target or keyword
    if ($search = trim((string) $r->query('search', ''))) {
        $query->where(function ($q) use ($search) {
            $q->where('users.name', 'like', "%{$search}%")
                ->orWhere('audit_logs.ip', 'like', "%{$search}%")
                ->orWhere('audit_logs.action', 'like', "%{$search}%")
                ->orWhere('audit_logs.target_type', 'like', "%{$search}%")
                ->orWhere('audit_logs.target_id', 'like', "%{$search}%")
                ->orWhere('audit_logs.user_agent', 'like', "%{$search}%");
        });
    }

    // Filter by action
    if ($action = $r->query('action')) {
        $query->where('audit_logs.action', $action);
    }

    // Filter by date range
    if ($from = $r->query('from')) {
        $query->whereDate('audit_logs.created_at', '>=', $from);
    }

    if ($to = $r->query('to')) {
        $query->whereDate('audit_logs.created_at', '<=', $to);
    }

    $filtered = (clone $query);

    // KPI summary for all logs today and selected filter results
    $today = now()->toDateString();

    $summary = [
        'today' => \App\Models\AuditLog::whereDate('created_at', $today)->count(),
        'login_failed' => \App\Models\AuditLog::where('action', 'login_failed')
            ->whereDate('created_at', $today)->count(),
        'settings_changes' => \App\Models\AuditLog::whereIn('action', [
            'branding_updated',
            'footer_updated',
            'monthly_defaults_updated',
        ])->whereDate('created_at', $today)->count(),
        'work_logs_reports' => \App\Models\AuditLog::whereIn('action', [
            'work_log_created',
            'monthly_report_created',
            'monthly_report_updated',
            'monthly_report_deleted',
        ])->whereDate('created_at', $today)->count(),
        'filtered_total' => (clone $filtered)->count('audit_logs.id'),
    ];

    // Export all filtered records when requested
    if ($r->query('export') === 'json') {
        return response()->json([
            'summary' => $summary,
            'data' => $filtered->orderByDesc('audit_logs.id')->get(),
        ]);
    }

    return response()->json([
        'summary' => $summary,
        'data' => $query->orderByDesc('audit_logs.id')->paginate(20)->withQueryString()->items(),
        'current_page' => $r->integer('page', 1),
        'last_page' => max(1, (int) ceil((clone $query)->count('audit_logs.id') / 20)),
        'per_page' => 20,
        'total' => (clone $query)->count('audit_logs.id'),
    ]);
})->middleware(['auth:sanctum', EnsureUserIsActive::class]);


/*
|--------------------------------------------------------------------------
| Repairs
|--------------------------------------------------------------------------
*/

Route::prefix('v1/repairs')
    ->middleware(['auth:sanctum', EnsureUserIsActive::class])
    ->group(function () {

       $c = \App\Modules\Repairs\Controllers\RepairController::class;

// Report and Options ត្រូវនៅមុន {ticket}
    Route::get('report', [$c, 'report']);

        // Options ត្រូវនៅមុន {ticket}
        Route::put('options', [$c, 'savePublicOptions']);
Route::patch('{ticket}/complete', [$c, 'complete'])
    ->whereNumber('ticket');

Route::patch('{ticket}/return', [$c, 'giveBack'])
    ->whereNumber('ticket');

Route::put('{ticket}', [$c, 'update'])
    ->whereNumber('ticket')
    ->name('repairs.update.route');

Route::get('{ticket}/photo', [$c, 'photo'])
    ->whereNumber('ticket');

});
/*
|--------------------------------------------------------------------------
| Public Repair Request - QR
|--------------------------------------------------------------------------
*/

Route::prefix('v1/repairs')->middleware(['auth:sanctum', EnsureUserIsActive::class])->group(function () {
   
$c = \App\Modules\Repairs\Controllers\RepairController::class;
   
    Route::get('/', [$c, 'index']);
    Route::post('/', [$c, 'store']);
 

    // ដាក់ options មុន {ticket}
    Route::put('options', [$c, 'savePublicOptions']);

    Route::patch('{ticket}/complete', [$c, 'complete']);
    Route::patch('{ticket}/return', [$c, 'giveBack']);
    Route::put('{ticket}', [$c, 'update'])->name('repairs.update.route');
    Route::get('{ticket}/photo', [$c, 'photo']);
});
$repairController = \App\Modules\Repairs\Controllers\RepairController::class;

Route::get('v1/public/repairs/options', [
    $repairController,
    'publicOptions'
]);

Route::post('v1/public/repairs', [
    $repairController,
    'publicStore'
])->middleware('throttle:5,1');

/*
|--------------------------------------------------------------------------
| Repairs - Authenticated
|--------------------------------------------------------------------------
*/

Route::prefix('v1/repairs')->middleware([
    'auth:sanctum',
    EnsureUserIsActive::class
])->group(function () use ($repairController) {
   
    Route::get('/', [$repairController, 'index']);
   
    Route::patch('{ticket}/start', [
    $repairController,
    'start'])->whereNumber('ticket');

    Route::patch('{ticket}/complete', [$repairController, 'complete']);
    Route::patch('{ticket}/return', [$repairController, 'giveBack']);

    Route::put('{ticket}', [$repairController, 'update']);
    Route::get('{ticket}/photo', [$repairController, 'photo']);

    Route::put('options', [
        $repairController,
        'savePublicOptions'
    ]);
});
/*
|--------------------------------------------------------------------------
| Data
|--------------------------------------------------------------------------
*/

Route::prefix('v1/data/{resource}')->middleware(['auth:sanctum', EnsureUserIsActive::class])->group(function () {
    $c = \App\Modules\Assets\Controllers\DataController::class;

    Route::get('/', [$c, 'index']);
    Route::post('/', [$c, 'store']);
    Route::put('{id}', [$c, 'update']);
});
Route::middleware(['auth:sanctum', EnsureUserIsActive::class])
    ->prefix('v1/wifi')
    ->group(function () {
        $c = \App\Modules\Assets\Controllers\WifiController::class;

        // Floor Management
        Route::get('/floors', [$c, 'floors']);
        Route::post('/floors', [$c, 'storeFloor']);
        Route::put('/floors/{id}', [$c, 'updateFloor'])->whereNumber('id');
        Route::patch('/floors/{id}/toggle', [$c, 'toggleFloor'])->whereNumber('id');

        // Checklist Item Management
        Route::get('/check-items', [$c, 'checkItems']);
        Route::post('/check-items', [$c, 'storeCheckItem']);
        Route::put('/check-items/{id}', [$c, 'updateCheckItem'])->whereNumber('id');
        Route::patch('/check-items/{id}/toggle', [$c, 'toggleCheckItem'])->whereNumber('id');

        // Daily Checklist
        Route::get('/daily-checks', [$c, 'dailyChecks']);
        Route::post('/daily-checks', [$c, 'saveDailyChecks']);
        // Daily Checklist History
        Route::get('/daily-checks/history', [$c, 'dailyCheckHistory']);
    });
/*
|--------------------------------------------------------------------------
| Reports
|--------------------------------------------------------------------------
*/

Route::get('v1/reports', function (Request $r) {
    foreach (['repairs', 'assets', 'labs', 'speed_logs'] as $m) {
        abort_unless($r->user()->hasPermission("$m.view"), 403);
    }

    $r->validate(['from' => 'nullable|date', 'to' => 'nullable|date']);

    $db = fn ($table) => DB::table($table);

    $period = fn ($q, $column) => $q
        ->when($r->query('from'), fn ($q, $d) => $q->whereDate($column, '>=', $d))
        ->when($r->query('to'), fn ($q, $d) => $q->whereDate($column, '<=', $d));

    $sum = 'SUM(qty_total) total, SUM(qty_broken) broken, SUM(qty_total - qty_broken) working';

    return [
        'Equipment by floor' => $db('equipment')
            ->selectRaw('floor, name, SUM(qty_total) total, SUM(qty_total - qty_repairable - qty_broken) working, SUM(qty_repairable) repairable, SUM(qty_broken) unrepairable')
            ->groupBy('floor', 'name')->orderBy('floor')->get(),

        'Lab status' => $db('lab_items')
            ->selectRaw("lab, item, $sum")
            ->groupBy('lab', 'item')->orderBy('lab')->get(),

        'Repairs' => $period($db('repair_tickets'), 'received_at')
            ->selectRaw('requester_type, status, COUNT(*) total')
            ->groupBy('requester_type', 'status')->get(),

        'Internet speed (average)' => $period($db('speed_logs'), 'measured_at')
            ->selectRaw('floor, COUNT(*) tests, ROUND(AVG(download_mbps), 2) download, ROUND(AVG(upload_mbps), 2) upload, ROUND(AVG(ping_ms)) ping')
            ->groupBy('floor')->get(),
    ];
})->middleware(['auth:sanctum', EnsureUserIsActive::class]);

/*
|--------------------------------------------------------------------------
| Backups
|--------------------------------------------------------------------------
*/

Route::prefix('v1/backups')->middleware(['auth:sanctum', EnsureUserIsActive::class])->group(function () {
    $admin = fn ($r) => abort_unless($r->user()->hasRole('admin'), 403);

    Route::get('/', function (Request $r) use ($admin) {
        $admin($r);

        return collect(glob(storage_path('app/backups/*.sql')))->sortDesc()->values()
            ->map(fn ($f) => ['name' => basename($f), 'size_kb' => round(filesize($f) / 1024, 1)]);
    });

    Route::post('/', function (Request $r) use ($admin) {
        $admin($r);

        return ['name' => \App\Modules\Backup\Services\BackupService::run($r->user()->id)];
    });

    Route::get('{name}', function (Request $r, string $name) use ($admin) {
        $admin($r);

        $path = storage_path("app/backups/$name");
        abort_unless(is_file($path), 404);

        \App\Models\AuditLog::record('backup_downloaded', $r->user()->id, null, null, ['file' => $name]);

        return response()->download($path);
    })->where('name', 'backup_[0-9_]+\.sql');

    Route::delete('{name}', function (Request $r, string $name) use ($admin) {
        $admin($r);

        $path = storage_path("app/backups/$name");
        abort_unless(is_file($path), 404);

        unlink($path);

        \App\Models\AuditLog::record('backup_deleted', $r->user()->id, null, ['file' => $name]);

        return ['message' => 'Deleted'];
    })->where('name', 'backup_[0-9_]+\.sql');

    Route::post('{name}/restore', function (Request $r, string $name) use ($admin) {
        $admin($r);

        $r->validate(['password' => 'required|current_password:sanctum']);

        abort_unless(is_file(storage_path("app/backups/$name")), 404);

        return ['safety' => \App\Modules\Backup\Services\BackupService::restore($name, $r->user()->id)];
    })->where('name', 'backup_[0-9_]+\.sql')->middleware('throttle:5,1');
});

/*
|--------------------------------------------------------------------------
| Password
|--------------------------------------------------------------------------
*/

Route::middleware(['auth:sanctum', EnsureUserIsActive::class])->group(function () {
    Route::patch('v1/password', function (Request $r) {
        $data = $r->validate([
            'current_password' => 'required|current_password:sanctum',
            'password' => 'required|string|min:8|confirmed|different:current_password',
        ]);

        $user = $r->user();

        $user->forceFill([
            'password' => Hash::make($data['password']),
        ])->save();

        $user->tokens()->where('id', '!=', $user->currentAccessToken()->id)->delete();

        \App\Models\AuditLog::record('password_changed', $user->id);

        return ['message' => 'Password changed'];
    });

    Route::patch('v1/users/{user}/password', function (Request $r, \App\Models\User $user) {
        abort_unless($r->user()->hasRole('admin'), 403);
        abort_if($user->is($r->user()), 422, 'Use Change password for your own account');

        $data = $r->validate(['password' => 'required|string|min:8']);

        $user->forceFill([
            'password' => Hash::make($data['password']),
        ])->save();

        $user->tokens()->delete();

        \App\Models\AuditLog::record('password_reset', $r->user()->id, $user);

        return ['message' => 'Password reset'];
    })->whereNumber('user');
});

/*
|--------------------------------------------------------------------------
| Roles and Permissions
|--------------------------------------------------------------------------
*/

Route::middleware(['auth:sanctum', EnsureUserIsActive::class])->group(function () {
    $admin = fn ($r) => abort_unless($r->user()->hasRole('admin'), 403);

    Route::get('v1/roles', function (Request $r) use ($admin) {
        $admin($r);

        return [
            'roles' => \App\Models\Role::with('permissions')->get(),
            'permissions' => \App\Models\Permission::orderBy('name')->pluck('name'),
        ];
    });

    Route::post('v1/users', function (Request $r) use ($admin) {
        $admin($r);

        $data = $r->validate([
            'name' => 'required|string|max:255',
            'email' => 'required|email|unique:users,email',
            'password' => 'required|string|min:8',
            'role' => 'required|exists:roles,name',
        ]);

        $user = \App\Models\User::create([
            'name' => $data['name'],
            'email' => $data['email'],
            'password' => Hash::make($data['password']),
        ]);

        $user->roles()->sync(\App\Models\Role::where('name', $data['role'])->pluck('id'));

        \App\Models\AuditLog::record('user_created', $r->user()->id, $user, null, [
            'email' => $user->email,
            'role' => $data['role'],
        ]);

        return response()->json($user, 201);
    });

    Route::patch('v1/users/{user}/role', function (Request $r, \App\Models\User $user) use ($admin) {
        $admin($r);

        abort_if($user->is($r->user()), 422, 'You cannot change your own role');

        $data = $r->validate(['role' => 'required|exists:roles,name']);

        $old = $user->roles()->pluck('name')->all();

        $user->roles()->sync(\App\Models\Role::where('name', $data['role'])->pluck('id'));

        \App\Models\AuditLog::record('role_changed', $r->user()->id, $user, ['roles' => $old], ['roles' => [$data['role']]]);

        return $user->load('roles');
    });

    Route::put('v1/roles/{role}/permissions', function (Request $r, \App\Models\Role $role) use ($admin) {
        $admin($r);

        abort_if($role->name === 'admin', 422, 'Admin always has full access');

        $data = $r->validate([
            'permissions' => 'present|array',
            'permissions.*' => 'exists:permissions,name',
        ]);

        $old = $role->permissions()->pluck('name')->all();

        $role->permissions()->sync(\App\Models\Permission::whereIn('name', $data['permissions'])->pluck('id'));

        \App\Models\AuditLog::record('permissions_updated', $r->user()->id, $role, ['permissions' => $old], $data);

        return $role->load('permissions');
    });
});

/*
|--------------------------------------------------------------------------
| Inspections
|--------------------------------------------------------------------------
*/

Route::middleware(['auth:sanctum', EnsureUserIsActive::class])->group(function () {
    Route::get('v1/inspections', function (Request $r) {
        abort_unless($r->user()->hasPermission('assets.view'), 403);

        return DB::table('inspections as i')
            ->join('equipment as e', 'e.id', '=', 'i.equipment_id')
            ->join('users as u', 'u.id', '=', 'i.user_id')
            ->select('i.*', 'e.floor', 'e.name', 'u.name as inspector')
            ->orderByDesc('i.id')->limit(100)->get();
    });

    Route::post('v1/inspections', function (Request $r) {
        abort_unless($r->user()->hasPermission('assets.update'), 403);

        $data = $r->validate([
            'equipment_id' => 'required|exists:equipment,id',
            'inspected_at' => 'required|date',
            'qty_repairable' => 'required|integer|min:0',
            'qty_unrepairable' => 'required|integer|min:0',
            'note' => 'nullable|string|max:255',
        ]);

        $db = fn ($table) => DB::table($table);
        $item = $db('equipment')->find($data['equipment_id']);
        $working = $item->qty_total - $data['qty_repairable'] - $data['qty_unrepairable'];

        abort_if($working < 0, 422, 'Broken quantity is more than total');

        DB::transaction(function () use ($db, $data, $working, $item, $r) {
            $db('inspections')->insert($data + [
                'user_id' => $r->user()->id,
                'qty_working' => $working,
                'created_at' => now(),
                'updated_at' => now(),
            ]);

            $db('equipment')->where('id', $item->id)->update([
                'qty_repairable' => $data['qty_repairable'],
                'qty_broken' => $data['qty_unrepairable'],
                'updated_at' => now(),
            ]);

            \App\Models\AuditLog::record('inspection_recorded', $r->user()->id, null, (array) $item, $data);
        });

        return response()->json(['message' => 'Saved'], 201);
    });
});

/*
|--------------------------------------------------------------------------
| Branding
|--------------------------------------------------------------------------
*/

Route::get('v1/branding', fn () => DB::table('settings')->pluck('value', 'key'));

Route::middleware(['auth:sanctum', EnsureUserIsActive::class])->group(function () {
    $admin = fn ($r) => abort_unless($r->user()->hasRole('admin'), 403);

    Route::post('v1/branding', function (Request $r) use ($admin) {
        $admin($r);

        $data = $r->validate([
            'name' => 'required|string|max:60',
            'color' => ['required', 'regex:/^#[0-9a-fA-F]{6}$/'],
            'khmer_font' => 'required|in:Siemreap,Battambang,Kantumruy Pro,Noto Sans Khmer',
            'latin_font' => 'required|in:Segoe UI,Arial,Times New Roman',
            'gradient' => 'required|boolean',
            'logo' => ['nullable', 'string', 'max:1400000', 'regex:#^data:image/(png|jpeg);base64,[A-Za-z0-9+/=]+$#'],
        ]);

        if (empty($data['logo'])) {
            unset($data['logo']);
        }

        foreach ($data as $key => $value) {
            DB::table('settings')->updateOrInsert(
                ['key' => $key],
                ['value' => (string) $value]
            );
        }

        \App\Models\AuditLog::record('branding_updated', $r->user()->id, null, null, collect($data)->except('logo')->all());

        return ['message' => 'Saved'];
    });

    Route::delete('v1/data/{resource}/{id}', function (Request $r, string $resource, int $id) use ($admin) {
        $admin($r);

        $table = [
            'equipment' => 'equipment',
            'labs' => 'lab_items',
            'speed' => 'speed_logs',
            'events' => 'events',
        ][$resource] ?? abort(404);

        $old = DB::table($table)->find($id);
        abort_unless($old, 404);

        DB::table($table)->where('id', $id)->delete();

        \App\Models\AuditLog::record("{$resource}_deleted", $r->user()->id, null, (array) $old);

        return ['message' => 'Deleted'];
    })->whereNumber('id');

 Route::delete(
    'v1/repairs/{ticket}',
    [\App\Modules\Repairs\Controllers\RepairController::class, 'destroy']
)->whereNumber('ticket');

    Route::post('v1/backups/{name}/restore', function (Request $r, string $name) use ($admin) {
        $admin($r);

        $r->validate(['password' => 'required|current_password:sanctum']);

        abort_unless(is_file(storage_path("app/backups/$name")), 404);

        return ['safety' => \App\Modules\Backup\Services\BackupService::restore($name, $r->user()->id)];
    })->where('name', 'backup_[0-9_]+\.sql')->middleware('throttle:5,1');
});

/*
|--------------------------------------------------------------------------
| Profile, Dashboard and Notifications
|--------------------------------------------------------------------------
*/

Route::middleware(['auth:sanctum', EnsureUserIsActive::class])->group(function () {
    Route::get('v1/profile', [\App\Modules\Users\Controllers\ProfileController::class, 'show']);
    Route::patch('v1/profile', [\App\Modules\Users\Controllers\ProfileController::class, 'update']);
    Route::get('v1/dashboard', \App\Modules\Reports\Controllers\DashboardController::class);
    Route::get('v1/notifications', [\App\Modules\Notifications\Controllers\NotificationController::class, 'index']);
    Route::post('v1/notifications/read', [\App\Modules\Notifications\Controllers\NotificationController::class, 'markRead']);
    Route::get('v1/report/{category}', \App\Modules\Reports\Controllers\ReportController::class);
});

/*
|--------------------------------------------------------------------------
| Profile Avatar
|--------------------------------------------------------------------------
*/

Route::middleware(['auth:sanctum', EnsureUserIsActive::class])->group(function () {
    Route::put('v1/profile/avatar', function (Request $r) {
        $data = $r->validate([
            'image' => ['required', 'string', 'max:400000', 'regex:#^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$#'],
        ]);

        $binary = base64_decode(substr($data['image'], strpos($data['image'], ',') + 1), true);
        $info = $binary ? @getimagesizefromstring($binary) : false;

        abort_unless($info && in_array($info['mime'], ['image/png', 'image/jpeg', 'image/webp'], true), 422, 'Invalid image');

        DB::table('user_avatars')->updateOrInsert(
            ['user_id' => $r->user()->id],
            ['image' => $data['image'], 'updated_at' => now()]
        );

        \App\Models\AuditLog::record('avatar_updated', $r->user()->id);

        return ['message' => 'Saved'];
    });

    Route::delete('v1/profile/avatar', function (Request $r) {
        DB::table('user_avatars')->where('user_id', $r->user()->id)->delete();

        \App\Models\AuditLog::record('avatar_removed', $r->user()->id);

        return ['message' => 'Removed'];
    });
});

/*
|--------------------------------------------------------------------------
| Inventory
|--------------------------------------------------------------------------
*/

Route::prefix('v1/inventory')->middleware(['auth:sanctum', EnsureUserIsActive::class])->group(function () {
    $c = \App\Modules\Inventory\Controllers\InventoryController::class;

    Route::get('/', [$c, 'index']);
    Route::post('/', [$c, 'store']);
    Route::put('{id}', [$c, 'update'])->whereNumber('id');
    Route::post('{id}/move', [$c, 'move'])->whereNumber('id');
    Route::delete('{id}', [$c, 'destroy'])->whereNumber('id');
});

/*
|--------------------------------------------------------------------------
| Footer
|--------------------------------------------------------------------------
*/

/*
|--------------------------------------------------------------------------
| Footer
|--------------------------------------------------------------------------
*/

Route::post('v1/footer', function (Request $r) {
    abort_unless($r->user()->hasRole('admin'), 403);

    $data = $r->validate([
        'text' => 'nullable|string|max:300',
        'enabled' => 'required|boolean',
        'speed' => 'required|in:slow,normal,fast',
    ]);

    $db = fn () => DB::table('settings');

    $old = $db()
        ->whereIn('key', ['footer_text', 'footer_enabled', 'footer_speed'])
        ->pluck('value', 'key')
        ->all();

    $values = [
        'footer_text' => (string) ($data['text'] ?? ''),
        'footer_enabled' => $data['enabled'] ? '1' : '0',
        'footer_speed' => $data['speed'],
    ];

    foreach ($values as $key => $value) {
        $db()->updateOrInsert(
            ['key' => $key],
            ['value' => $value]
        );
    }

    \App\Models\AuditLog::record(
        'footer_updated',
        $r->user()->id,
        null,
        $old,
        $values
    );

    return ['message' => 'Saved'];
})->middleware(['auth:sanctum', EnsureUserIsActive::class]);

/*
|--------------------------------------------------------------------------
| Staff
|--------------------------------------------------------------------------
*/
Route::prefix('v1/staff')
    ->middleware(['auth:sanctum', EnsureUserIsActive::class])
    ->group(function () {
        $c = \App\Modules\Staff\Controllers\StaffController::class;

        Route::get('/', [$c, 'index']);
        Route::post('/', [$c, 'store']);
        Route::post('import', [$c, 'import']);

        Route::post('{id}/telegram-link', [$c, 'createTelegramLink'])
            ->whereNumber('id');

        Route::put('{id}', [$c, 'update'])->whereNumber('id');
        Route::delete('{id}', [$c, 'destroy'])->whereNumber('id');
    });

/*
|--------------------------------------------------------------------------
| Telegram Webhook (Public endpoint)
|--------------------------------------------------------------------------
*/

Route::post(
    'telegram/webhook',
    [\App\Modules\Staff\Controllers\TelegramWebhookController::class, 'handle']
);

/*
|--------------------------------------------------------------------------
| Documents
|--------------------------------------------------------------------------
*/

Route::prefix('v1/documents')->middleware(['auth:sanctum', EnsureUserIsActive::class])->group(function () {
    $c = \App\Modules\Documents\Controllers\DocumentController::class;

    Route::get('in/{id}/file', [$c, 'file'])->whereNumber('id');
    Route::patch('out/{id}/done', [$c, 'markDone'])->whereNumber('id');
    Route::get('{kind}', [$c, 'index'])->whereIn('kind', ['in', 'out']);
    Route::post('{kind}', [$c, 'store'])->whereIn('kind', ['in', 'out']);
    Route::post('{kind}/{id}', [$c, 'update'])->whereIn('kind', ['in', 'out'])->whereNumber('id');
    Route::delete('{kind}/{id}', [$c, 'destroy'])->whereIn('kind', ['in', 'out'])->whereNumber('id');
});

/*
|--------------------------------------------------------------------------
| Expenses
|--------------------------------------------------------------------------
*/

Route::prefix('v1/expenses')->middleware(['auth:sanctum', EnsureUserIsActive::class])->group(function () {
    $c = \App\Modules\Expenses\Controllers\ExpenseController::class;

    Route::get('/', [$c, 'index']);
    Route::post('/', [$c, 'store']);
    Route::post('import', [$c, 'import']);
    Route::get('{id}/receipt', [$c, 'receipt'])->whereNumber('id');
    Route::patch('{id}/purchased', [$c, 'markPurchased']);
    Route::post('{id}', [$c, 'update']);
    Route::delete('{id}', [$c, 'destroy']);
});

/*
|--------------------------------------------------------------------------
| Monthly Reports
|--------------------------------------------------------------------------
*/

Route::prefix('v1/monthly')->middleware(['auth:sanctum', EnsureUserIsActive::class])->group(function () {
    $c = MonthlyController::class;

    $report = [
        'unit' => 'it_office|it_faculty',
        'month' => '\d{4}-(0[1-9]|1[0-2])',
    ];

    Route::get('logs', [$c, 'logs']);
    Route::post('logs', [$c, 'storeLog']);
    Route::put('logs/{id}', [$c, 'updateLog'])->whereNumber('id');
    Route::delete('logs/{id}', [$c, 'destroyLog'])->whereNumber('id');

    Route::get('suggestions', [$c, 'suggestions']);
    Route::get('reports', [$c, 'index']);
    Route::get('reports/{unit}/{month}', [$c, 'show'])->where($report);
    Route::put('reports/{unit}/{month}', [$c, 'save'])->where($report);
    Route::delete('reports/{id}', [$c, 'destroy'])->whereNumber('id');
});

/*
|--------------------------------------------------------------------------
| Monthly Report Defaults - NEW
|--------------------------------------------------------------------------
*/

Route::middleware(['auth:sanctum', EnsureUserIsActive::class])->group(function () {
    $admin = fn (Request $r) => abort_unless($r->user()->hasRole('admin'), 403);

    /*
     * Get monthly report defaults.
     * Admin only.
     */
    Route::get('v1/monthly/defaults', function (Request $r) use ($admin) {
        $admin($r);

        $settings = DB::table('settings')
            ->whereIn('key', [
                'monthly_it_office_report_header',
                'monthly_it_office_manager_name',
                'monthly_it_office_phone',
                'monthly_it_office_signer_title',
                'monthly_it_office_signer_name',

                'monthly_it_faculty_report_header',
                'monthly_it_faculty_manager_name',
                'monthly_it_faculty_phone',
                'monthly_it_faculty_signer_title',
                'monthly_it_faculty_signer_name',
            ])
            ->pluck('value', 'key');

        $defaults = [];

        foreach (['it_office', 'it_faculty'] as $unit) {
            $prefix = "monthly_{$unit}_";

            $defaults[$unit] = [
                'report_header' => $settings->get($prefix . 'report_header', ''),
                'manager_name' => $settings->get($prefix . 'manager_name', ''),
                'phone' => $settings->get($prefix . 'phone', ''),
                'signer_title' => $settings->get($prefix . 'signer_title', ''),
                'signer_name' => $settings->get($prefix . 'signer_name', ''),
            ];
        }

        return ['defaults' => $defaults];
    });

    /*
     * Save monthly report defaults.
     * Admin only.
     */
    Route::put('v1/monthly/defaults', function (Request $r) use ($admin) {
        $admin($r);

        $data = $r->validate([
            'defaults' => 'required|array',

            'defaults.it_office' => 'required|array',
            'defaults.it_office.report_header' => 'nullable|string|max:300',
            'defaults.it_office.manager_name' => 'nullable|string|max:150',
            'defaults.it_office.phone' => 'nullable|string|max:50',
            'defaults.it_office.signer_title' => 'nullable|string|max:300',
            'defaults.it_office.signer_name' => 'nullable|string|max:150',

            'defaults.it_faculty' => 'required|array',
            'defaults.it_faculty.report_header' => 'nullable|string|max:300',
            'defaults.it_faculty.manager_name' => 'nullable|string|max:150',
            'defaults.it_faculty.phone' => 'nullable|string|max:50',
            'defaults.it_faculty.signer_title' => 'nullable|string|max:300',
            'defaults.it_faculty.signer_name' => 'nullable|string|max:150',
        ]);

        DB::transaction(function () use ($data) {
            foreach (['it_office', 'it_faculty'] as $unit) {
                $prefix = "monthly_{$unit}_";

                foreach ([
                    'report_header',
                    'manager_name',
                    'phone',
                    'signer_title',
                    'signer_name',
                ] as $field) {
                    DB::table('settings')->updateOrInsert(
                        ['key' => $prefix . $field],
                        ['value' => (string) ($data['defaults'][$unit][$field] ?? '')]
                    );
                }
            }
        });

        \App\Models\AuditLog::record('monthly_defaults_updated', $r->user()->id);

        return ['message' => 'Monthly report defaults saved successfully'];
    });
    /*
|--------------------------------------------------------------------------
| Lab Daily Checklists
|--------------------------------------------------------------------------
*/

Route::middleware(['auth:sanctum', EnsureUserIsActive::class])->group(function () {
    Route::get('v1/lab-checklists', [
        \App\Http\Controllers\LabChecklistController::class,
        'index'
    ]);

    Route::post('v1/lab-checklists', [
        \App\Http\Controllers\LabChecklistController::class,
        'store'
    ]);

    Route::delete('v1/lab-checklists/{id}', [
        \App\Http\Controllers\LabChecklistController::class,
        'destroy'
    ])->whereNumber('id');
});

});

Route::prefix('v1')->middleware(['auth:sanctum', \App\Http\Middleware\EnsureUserIsActive::class])->group(function () {
    $c = \App\Modules\Settings\Controllers\SettingsController::class;
    Route::get('sessions', [$c, 'sessions']);
    Route::post('sessions/revoke-others', [$c, 'revokeOthers']);
    Route::delete('sessions/{id}', [$c, 'revoke'])->whereNumber('id');
    Route::get('settings/report-defaults', [$c, 'reportDefaults']);
    Route::put('settings/report-defaults/{unit}', [$c, 'saveDefaults'])->whereIn('unit', ['it_office', 'it_faculty']);
    Route::get('system', [$c, 'system']);
    Route::post('branding/reset', [$c, 'resetBranding']);
    Route::delete('branding/logo', [$c, 'removeLogo']);
});
