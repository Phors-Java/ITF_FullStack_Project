# setup-auth.ps1 : run inside the Laravel "backend" folder
if (-not (Test-Path "artisan")) { Write-Error "Run this inside the backend folder"; exit 1 }

function Save-File($path, $text) {
    $full = Join-Path (Get-Location).Path $path
    New-Item -ItemType Directory -Force -Path (Split-Path $full) | Out-Null
    if ((Test-Path $full) -and -not (Test-Path "$full.bak")) { Copy-Item $full "$full.bak" }
    [IO.File]::WriteAllText($full, $text, (New-Object Text.UTF8Encoding $false))
    Write-Host "Saved $path"
}

# 1. Sanctum
if (-not (Test-Path "routes/api.php") -or -not (Select-String -Path composer.json -Pattern "laravel/sanctum" -Quiet)) {
    php artisan install:api --no-interaction
    if ($LASTEXITCODE -ne 0) { Write-Error "install:api failed"; exit 1 }
}

# 2. Migration
Save-File "database/migrations/2030_01_01_000000_ensure_is_active_on_users.php" @'
<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasColumn('users', 'is_active')) {
            Schema::table('users', fn (Blueprint $table) => $table->boolean('is_active')->default(true));
        }
    }

    public function down(): void {}
};
'@

# 3. User model
$model = Get-Content "app/Models/User.php" -Raw
if ($model -notmatch "HasApiTokens") {
    $new = $model -replace "(namespace App\\Models;)", "`$1`r`n`r`nuse Laravel\Sanctum\HasApiTokens;"
    $new = $new -replace "use HasFactory, Notifiable;", "use HasApiTokens, HasFactory, Notifiable;"
    if ($new -notmatch "use HasApiTokens,") { Write-Error "Please add HasApiTokens to User.php by hand"; exit 1 }
    Save-File "app/Models/User.php" $new
}

# 4. Middleware
Save-File "app/Http/Middleware/EnsureUserIsActive.php" @'
<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureUserIsActive
{
    public function handle(Request $request, Closure $next): Response
    {
        if (! $request->user()->is_active) {
            $request->user()->tokens()->delete();
            return response()->json(['message' => 'Account disabled'], 401);
        }

        return $next($request);
    }
}
'@

# 5. Controller
Save-File "app/Modules/Auth/Controllers/AuthController.php" @'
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
            return response()->json(['message' => 'Invalid login'], 401);
        }

        return ['token' => $user->createToken('api')->plainTextToken, 'user' => $user];
    }

    public function logout(Request $request)
    {
        $request->user()->currentAccessToken()->delete();

        return ['message' => 'Logged out'];
    }
}
'@

# 6. Routes
$routes = Get-Content "routes/api.php" -Raw
if ($routes -notmatch "AuthController") {
    $routes += @'

Route::prefix('v1/auth')->group(function () {
    $auth = \App\Modules\Auth\Controllers\AuthController::class;

    Route::post('login', [$auth, 'login'])->middleware('throttle:5,1');

    Route::middleware(['auth:sanctum', \App\Http\Middleware\EnsureUserIsActive::class])->group(function () use ($auth) {
        Route::post('logout', [$auth, 'logout']);
        Route::get('me', fn (\Illuminate\Http\Request $r) => $r->user());
    });
});
'@
    Save-File "routes/api.php" $routes
} else {
    Write-Warning "routes/api.php already mentions AuthController: check it by hand"
}

# 7. Migrate and create a test admin
php artisan migrate
if ($LASTEXITCODE -ne 0) { Write-Error "Migration failed: check MySQL and .env"; exit 1 }
php artisan tinker --execute="App\Models\User::firstOrCreate(['email'=>'admin@example.com'],['name'=>'Admin','password'=>'ChangeMe123!']);"

# 8. Start server and test login
Start-Process php -ArgumentList "artisan","serve"
Start-Sleep -Seconds 4
$body = @{ email = "admin@example.com"; password = "ChangeMe123!" } | ConvertTo-Json
try {
    $res = Invoke-RestMethod -Uri "http://127.0.0.1:8000/api/v1/auth/login" -Method Post -ContentType "application/json" -Body $body
    if ($res.token) { Write-Host "SUCCESS: login works" -ForegroundColor Green }
    else { Write-Warning "No token returned" }
} catch {
    Write-Warning "Login test failed: $($_.Exception.Message)"
}