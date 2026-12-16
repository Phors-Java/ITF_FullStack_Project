<?php

namespace App\Modules\Auth\Controllers;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;

class AuthController extends Controller
{
    public function login(Request $request)
    {
        $data = $request->validate([
            'email' => 'required|email',
            'password' => 'required|string',
            'remember' => 'sometimes|boolean',
        ]);

        $user = User::where('email', $data['email'])->first();

        if (! $user || ! Hash::check($data['password'], $user->password) || ! $user->is_active) {
            AuditLog::record('login_failed', $user?->id, null, null, ['email' => $data['email']]);

            return response()->json(['message' => 'Invalid login'], 401);
        }

        AuditLog::record('login', $user->id);
        // Clients that do not send "remember" (the mobile app) keep a 30-day token.
        $expires = $request->boolean('remember', true) ? now()->addDays(30) : now()->addHours(12);

        return ['token' => $user->createToken('api', ['*'], $expires)->plainTextToken, 'user' => $user];
    }

    public function logout(Request $request)
    {
        AuditLog::record('logout', $request->user()->id);
        $request->user()->currentAccessToken()->delete();

        return ['message' => 'Logged out'];
    }
}