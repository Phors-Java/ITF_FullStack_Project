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
        Route::get('me', fn (\Illuminate\Http\Request $r) => $r->user());
    });
});