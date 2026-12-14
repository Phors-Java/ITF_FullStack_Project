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