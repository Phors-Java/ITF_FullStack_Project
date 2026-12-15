if (-not (Test-Path "backend/artisan")) { Write-Error "Run inside MSM"; exit 1 }

function Read-File($path) { [IO.File]::ReadAllText((Join-Path (Get-Location).Path $path)) }
function Save-File($path, $text) {
    [IO.File]::WriteAllText((Join-Path (Get-Location).Path $path), $text, (New-Object Text.UTF8Encoding $false))
    Write-Host "Saved $path"
}

Save-File "backend/app/Modules/Users/Controllers/ProfileController.php" @'
<?php

namespace App\Modules\Users\Controllers;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Permission;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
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

        $login = DB::table('audit_logs')->where('user_id', $user->id)->where('action', 'login')
            ->orderByDesc('id')->skip(1)->limit(1)->value('created_at');

        return [
            'id' => $user->id,
            'name' => $user->name,
            'email' => $user->email,
            'created_at' => $user->created_at,
            'roles' => $user->roles()->get(['roles.id', 'roles.name']),
            'permissions' => $permissions,
            'is_admin' => $isAdmin,
            'last_login' => $login ? Carbon::parse($login)->toIso8601String() : null,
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

$p = "backend/app/Modules/Reports/Controllers/DashboardController.php"
$c = Read-File $p
$old = "->limit(8)->get(['a.action', 'a.created_at', 'u.name as user'])"
if ($c.Contains($old)) {
    $new = $old + "->map(function (`$a) { `$a->created_at = \Illuminate\Support\Carbon::parse(`$a->created_at)->toIso8601String(); return `$a; })"
    Save-File $p $c.Replace($old, $new)
} elseif (-not $c.Contains("toIso8601String")) {
    Write-Warning "Activity line not found in DashboardController"
}