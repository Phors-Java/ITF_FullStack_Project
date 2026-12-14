if (-not (Test-Path "artisan")) { Write-Error "Run inside backend"; exit 1 }

function Save-File($path, $text) {
    $full = Join-Path (Get-Location).Path $path
    New-Item -ItemType Directory -Force -Path (Split-Path $full) | Out-Null
    [IO.File]::WriteAllText($full, $text, (New-Object Text.UTF8Encoding $false))
    Write-Host "Saved $path"
}

Save-File "database/migrations/2030_01_02_000000_create_rbac_tables.php" @'
<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        foreach (['roles', 'permissions'] as $name) {
            Schema::create($name, function (Blueprint $t) {
                $t->id();
                $t->string('name')->unique();
            });
        }
        Schema::create('role_user', function (Blueprint $t) {
            $t->foreignId('role_id')->constrained()->cascadeOnDelete();
            $t->foreignId('user_id')->constrained()->cascadeOnDelete();
            $t->primary(['role_id', 'user_id']);
        });
        Schema::create('permission_role', function (Blueprint $t) {
            $t->foreignId('permission_id')->constrained()->cascadeOnDelete();
            $t->foreignId('role_id')->constrained()->cascadeOnDelete();
            $t->primary(['permission_id', 'role_id']);
        });
    }

    public function down(): void
    {
        foreach (['permission_role', 'role_user', 'permissions', 'roles'] as $name) {
            Schema::dropIfExists($name);
        }
    }
};
'@

# Add role helpers to User model
$model = Get-Content "app/Models/User.php" -Raw
if ($model -notmatch "function hasRole") {
    $methods = @'

    public function roles()
    {
        return $this->belongsToMany(\Illuminate\Database\Eloquent\Model::class === null ? null : Role::class);
    }

    public function hasRole(string $name): bool
    {
        return $this->roles()->where('name', $name)->exists();
    }

    public function hasPermission(string $name): bool
    {
        return $this->hasRole('admin') || $this->roles()
            ->whereHas('permissions', fn ($q) => $q->where('name', $name))->exists();
    }
}
'@
    $methods = $methods.Replace('\Illuminate\Database\Eloquent\Model::class === null ? null : Role::class', 'Role::class')
    Save-File "app/Models/User.php" ($model.Substring(0, $model.LastIndexOf('}')) + $methods)
}

Save-File "app/Models/Role.php" @'
<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Role extends Model
{
    public $timestamps = false;
    protected $guarded = [];

    public function permissions()
    {
        return $this->belongsToMany(Permission::class);
    }
}
'@

Save-File "app/Models/Permission.php" @'
<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Permission extends Model
{
    public $timestamps = false;
    protected $guarded = [];
}
'@

Save-File "database/seeders/RoleSeeder.php" @'
<?php

namespace Database\Seeders;

use App\Models\Permission;
use App\Models\Role;
use App\Models\User;
use Illuminate\Database\Seeder;

class RoleSeeder extends Seeder
{
    public function run(): void
    {
        $admin = Role::firstOrCreate(['name' => 'admin']);
        $tech = Role::firstOrCreate(['name' => 'technician']);
        $viewer = Role::firstOrCreate(['name' => 'viewer']);

        foreach (['repairs', 'assets', 'labs', 'speed_logs'] as $module) {
            foreach (['view', 'create', 'update'] as $action) {
                $p = Permission::firstOrCreate(['name' => "$module.$action"]);
                $tech->permissions()->syncWithoutDetaching($p->id);
                if ($action === 'view') {
                    $viewer->permissions()->syncWithoutDetaching($p->id);
                }
            }
        }

        User::where('email', 'admin@example.com')->firstOrFail()->roles()->syncWithoutDetaching($admin->id);

        User::firstOrCreate(['email' => 'tech@example.com'], ['name' => 'Tech', 'password' => 'ChangeMe123!'])
            ->roles()->syncWithoutDetaching($tech->id);
    }
}
'@

Save-File "app/Modules/Users/Controllers/UserController.php" @'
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

        $user->forceFill(['is_active' => $data['is_active']])->save();
        if (! $data['is_active']) {
            $user->tokens()->delete();
        }

        return $user;
    }
}
'@

$routes = Get-Content "routes/api.php" -Raw
if ($routes -notmatch "UserController") {
    $routes += @'

Route::prefix('v1')->middleware(['auth:sanctum', \App\Http\Middleware\EnsureUserIsActive::class])->group(function () {
    Route::get('users', [\App\Modules\Users\Controllers\UserController::class, 'index']);
    Route::patch('users/{user}/active', [\App\Modules\Users\Controllers\UserController::class, 'setActive']);
});
'@
    Save-File "routes/api.php" $routes
}

php artisan migrate
if ($LASTEXITCODE -ne 0) { Write-Error "Migration failed"; exit 1 }
php artisan db:seed --class=RoleSeeder