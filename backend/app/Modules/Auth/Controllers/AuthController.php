<?php

namespace App\Modules\Auth\Controllers;

use App\Http\Controllers\Controller;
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
        ]);

        $user = User::where('email', $data['email'])->first();

        if (! $user || ! Hash::check($data['password'], $user->password) || ! $user->is_active) {
            \App\Models\AuditLog::record('login_failed', $user?->id, null, null, ['email' => $data['email']]);
        return response()->json(['message' => 'Invalid login'], 401);
        }

        \App\Models\AuditLog::record('login', $user->id);
        return ['token' => $user->createToken('api')->plainTextToken, 'user' => $user];
    }

    public function logout(Request $request)
    {
        $request->user()->currentAccessToken()->delete();

        \App\Models\AuditLog::record('logout', $request->user()->id);
        return ['message' => 'Logged out'];
    }
}