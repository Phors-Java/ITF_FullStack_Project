<?php

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

Route::get('/user', function (Request $request) {
    return $request->user();
})->middleware('auth:sanctum');

Route::prefix('v1/auth')->group(function () {
    $auth = \App\Modules\Auth\Controllers\AuthController::class;

    Route::post('login', [$auth, 'login'])->middleware('throttle:5,1');

    Route::middleware(['auth:sanctum', \App\Http\Middleware\EnsureUserIsActive::class])->group(function () use ($auth) {
        Route::post('logout', [$auth, 'logout']);
        Route::get('me', fn (\Illuminate\Http\Request $r) => $r->user()->load('roles'));
    });
});
Route::prefix('v1')->middleware(['auth:sanctum', \App\Http\Middleware\EnsureUserIsActive::class])->group(function () {
    Route::get('users', [\App\Modules\Users\Controllers\UserController::class, 'index']);
    Route::patch('users/{user}/active', [\App\Modules\Users\Controllers\UserController::class, 'setActive']);
});
Route::get('v1/audit-logs', function (\Illuminate\Http\Request $r) {
    abort_unless($r->user()->hasRole('admin'), 403);
    return \App\Models\AuditLog::latest('id')->paginate(20);
})->middleware(['auth:sanctum', \App\Http\Middleware\EnsureUserIsActive::class]);
Route::prefix('v1/repairs')->middleware(['auth:sanctum', \App\Http\Middleware\EnsureUserIsActive::class])->group(function () {
    $c = \App\Modules\Repairs\Controllers\RepairController::class;
    Route::get('/', [$c, 'index']);
    Route::post('/', [$c, 'store']);
    Route::patch('{ticket}/complete', [$c, 'complete']);
    Route::patch('{ticket}/return', [$c, 'giveBack']);
});
Route::prefix('v1/data/{resource}')->middleware(['auth:sanctum', \App\Http\Middleware\EnsureUserIsActive::class])->group(function () {
    $c = \App\Modules\Assets\Controllers\DataController::class;
    Route::get('/', [$c, 'index']);
    Route::post('/', [$c, 'store']);
    Route::put('{id}', [$c, 'update']);
});
Route::get('v1/reports', function (\Illuminate\Http\Request $r) {
    foreach (['repairs', 'assets', 'labs', 'speed_logs'] as $m) {
        abort_unless($r->user()->hasPermission("$m.view"), 403);
    }
    $r->validate(['from' => 'nullable|date', 'to' => 'nullable|date']);
    $db = fn ($table) => \Illuminate\Support\Facades\DB::table($table);
    $period = fn ($q, $column) => $q
        ->when($r->query('from'), fn ($q, $d) => $q->whereDate($column, '>=', $d))
        ->when($r->query('to'), fn ($q, $d) => $q->whereDate($column, '<=', $d));
    $sum = 'SUM(qty_total) total, SUM(qty_broken) broken, SUM(qty_total - qty_broken) working';

    return [
        'Equipment by floor' => $db('equipment')->selectRaw('floor, name, SUM(qty_total) total, SUM(qty_total - qty_repairable - qty_broken) working, SUM(qty_repairable) repairable, SUM(qty_broken) unrepairable')->groupBy('floor', 'name')->orderBy('floor')->get(),
        'Lab status' => $db('lab_items')->selectRaw("lab, item, $sum")->groupBy('lab', 'item')->orderBy('lab')->get(),
        'Repairs' => $period($db('repair_tickets'), 'received_at')->selectRaw('requester_type, status, COUNT(*) total')->groupBy('requester_type', 'status')->get(),
        'Internet speed (average)' => $period($db('speed_logs'), 'measured_at')->selectRaw('floor, COUNT(*) tests, ROUND(AVG(download_mbps), 2) download, ROUND(AVG(upload_mbps), 2) upload, ROUND(AVG(ping_ms)) ping')->groupBy('floor')->get(),
    ];
})->middleware(['auth:sanctum', \App\Http\Middleware\EnsureUserIsActive::class]);
Route::prefix('v1/backups')->middleware(['auth:sanctum', \App\Http\Middleware\EnsureUserIsActive::class])->group(function () {
    $admin = fn ($r) => abort_unless($r->user()->hasRole('admin'), 403);

    Route::get('/', function (\Illuminate\Http\Request $r) use ($admin) {
        $admin($r);
        return collect(glob(storage_path('app/backups/*.sql')))->sortDesc()->values()
            ->map(fn ($f) => ['name' => basename($f), 'size_kb' => round(filesize($f) / 1024, 1)]);
    });
    Route::post('/', function (\Illuminate\Http\Request $r) use ($admin) {
        $admin($r);
        return ['name' => \App\Modules\Backup\Services\BackupService::run($r->user()->id)];
    });
    Route::get('{name}', function (\Illuminate\Http\Request $r, string $name) use ($admin) {
        $admin($r);
        $path = storage_path("app/backups/$name");
        abort_unless(is_file($path), 404);
        \App\Models\AuditLog::record('backup_downloaded', $r->user()->id, null, null, ['file' => $name]);
        return response()->download($path);
    })->where('name', 'backup_[0-9_]+\.sql');
});
Route::middleware(['auth:sanctum', \App\Http\Middleware\EnsureUserIsActive::class])->group(function () {
    Route::patch('v1/password', function (\Illuminate\Http\Request $r) {
        $data = $r->validate([
            'current_password' => 'required|current_password:sanctum',
            'password' => 'required|string|min:8|confirmed|different:current_password',
        ]);
        $user = $r->user();
        $user->forceFill(['password' => \Illuminate\Support\Facades\Hash::make($data['password'])])->save();
        $user->tokens()->where('id', '!=', $user->currentAccessToken()->id)->delete();
        \App\Models\AuditLog::record('password_changed', $user->id);
        return ['message' => 'Password changed'];
    });

    Route::patch('v1/users/{user}/password', function (\Illuminate\Http\Request $r, \App\Models\User $user) {
        abort_unless($r->user()->hasRole('admin'), 403);
        abort_if($user->is($r->user()), 422, 'Use Change password for your own account');
        $data = $r->validate(['password' => 'required|string|min:8']);
        $user->forceFill(['password' => \Illuminate\Support\Facades\Hash::make($data['password'])])->save();
        $user->tokens()->delete();
        \App\Models\AuditLog::record('password_reset', $r->user()->id, $user);
        return ['message' => 'Password reset'];
    })->whereNumber('user');
});
Route::middleware(['auth:sanctum', \App\Http\Middleware\EnsureUserIsActive::class])->group(function () {
    $admin = fn ($r) => abort_unless($r->user()->hasRole('admin'), 403);

    Route::get('v1/roles', function (\Illuminate\Http\Request $r) use ($admin) {
        $admin($r);
        return ['roles' => \App\Models\Role::with('permissions')->get(), 'permissions' => \App\Models\Permission::orderBy('name')->pluck('name')];
    });

    Route::post('v1/users', function (\Illuminate\Http\Request $r) use ($admin) {
        $admin($r);
        $data = $r->validate([
            'name' => 'required|string|max:255',
            'email' => 'required|email|unique:users,email',
            'password' => 'required|string|min:8',
            'role' => 'required|exists:roles,name',
        ]);
        $user = \App\Models\User::create(['name' => $data['name'], 'email' => $data['email'], 'password' => \Illuminate\Support\Facades\Hash::make($data['password'])]);
        $user->roles()->sync(\App\Models\Role::where('name', $data['role'])->pluck('id'));
        \App\Models\AuditLog::record('user_created', $r->user()->id, $user, null, ['email' => $user->email, 'role' => $data['role']]);
        return response()->json($user, 201);
    });

    Route::patch('v1/users/{user}/role', function (\Illuminate\Http\Request $r, \App\Models\User $user) use ($admin) {
        $admin($r);
        abort_if($user->is($r->user()), 422, 'You cannot change your own role');
        $data = $r->validate(['role' => 'required|exists:roles,name']);
        $old = $user->roles()->pluck('name')->all();
        $user->roles()->sync(\App\Models\Role::where('name', $data['role'])->pluck('id'));
        \App\Models\AuditLog::record('role_changed', $r->user()->id, $user, ['roles' => $old], ['roles' => [$data['role']]]);
        return $user->load('roles');
    });

    Route::put('v1/roles/{role}/permissions', function (\Illuminate\Http\Request $r, \App\Models\Role $role) use ($admin) {
        $admin($r);
        abort_if($role->name === 'admin', 422, 'Admin always has full access');
        $data = $r->validate(['permissions' => 'present|array', 'permissions.*' => 'exists:permissions,name']);
        $old = $role->permissions()->pluck('name')->all();
        $role->permissions()->sync(\App\Models\Permission::whereIn('name', $data['permissions'])->pluck('id'));
        \App\Models\AuditLog::record('permissions_updated', $r->user()->id, $role, ['permissions' => $old], $data);
        return $role->load('permissions');
    });
});
Route::put('v1/repairs/{ticket}', [\App\Modules\Repairs\Controllers\RepairController::class, 'update'])
    ->middleware(['auth:sanctum', \App\Http\Middleware\EnsureUserIsActive::class])
    ->name('repairs.update.route');
Route::middleware(['auth:sanctum', \App\Http\Middleware\EnsureUserIsActive::class])->group(function () {
    Route::get('v1/inspections', function (\Illuminate\Http\Request $r) {
        abort_unless($r->user()->hasPermission('assets.view'), 403);
        return \Illuminate\Support\Facades\DB::table('inspections as i')
            ->join('equipment as e', 'e.id', '=', 'i.equipment_id')
            ->join('users as u', 'u.id', '=', 'i.user_id')
            ->select('i.*', 'e.floor', 'e.name', 'u.name as inspector')
            ->orderByDesc('i.id')->limit(100)->get();
    });

    Route::post('v1/inspections', function (\Illuminate\Http\Request $r) {
        abort_unless($r->user()->hasPermission('assets.update'), 403);
        $data = $r->validate([
            'equipment_id' => 'required|exists:equipment,id',
            'inspected_at' => 'required|date',
            'qty_repairable' => 'required|integer|min:0',
            'qty_unrepairable' => 'required|integer|min:0',
            'note' => 'nullable|string|max:255',
        ]);
        $db = fn ($table) => \Illuminate\Support\Facades\DB::table($table);
        $item = $db('equipment')->find($data['equipment_id']);
        $working = $item->qty_total - $data['qty_repairable'] - $data['qty_unrepairable'];
        abort_if($working < 0, 422, 'Broken quantity is more than total');

        \Illuminate\Support\Facades\DB::transaction(function () use ($db, $data, $working, $item, $r) {
            $db('inspections')->insert($data + ['user_id' => $r->user()->id, 'qty_working' => $working, 'created_at' => now(), 'updated_at' => now()]);
            $db('equipment')->where('id', $item->id)->update(['qty_repairable' => $data['qty_repairable'], 'qty_broken' => $data['qty_unrepairable'], 'updated_at' => now()]);
            \App\Models\AuditLog::record('inspection_recorded', $r->user()->id, null, (array) $item, $data);
        });

        return response()->json(['message' => 'Saved'], 201);
    });
});