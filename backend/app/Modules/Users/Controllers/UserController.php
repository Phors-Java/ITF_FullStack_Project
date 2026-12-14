<?php

namespace App\Modules\Users\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\Request;

class UserController extends Controller
{
    public function index(Request $request)
    {
        abort_unless($request->user()->hasRole('admin'), 403);

        return User::with('roles')->get();
    }

    public function setActive(Request $request, User $user)
    {
        abort_unless($request->user()->hasRole('admin'), 403);
        $data = $request->validate(['is_active' => 'required|boolean']);
        abort_if($user->is($request->user()), 422, 'You cannot change your own status');

        $old = (bool) $user->is_active;
        $user->forceFill(['is_active' => $data['is_active']])->save();
        if (! $data['is_active']) {
            $user->tokens()->delete();
        }

        \App\Models\AuditLog::record($data['is_active'] ? 'user_on' : 'user_off', $request->user()->id, $user, ['is_active' => $old], ['is_active' => (bool) $data['is_active']]);
        return $user;
    }
}