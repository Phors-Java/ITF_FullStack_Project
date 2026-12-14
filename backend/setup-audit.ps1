if (-not (Test-Path "artisan")) { Write-Error "Run inside backend"; exit 1 }

function Save-File($path, $text) {
    $full = Join-Path (Get-Location).Path $path
    New-Item -ItemType Directory -Force -Path (Split-Path $full) | Out-Null
    [IO.File]::WriteAllText($full, $text, (New-Object Text.UTF8Encoding $false))
    Write-Host "Saved $path"
}

Save-File "database/migrations/2030_01_03_000000_create_audit_logs_table.php" @'
<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('audit_logs', function (Blueprint $t) {
            $t->id();
            $t->unsignedBigInteger('user_id')->nullable()->index();
            $t->string('action');
            $t->string('target_type')->nullable();
            $t->unsignedBigInteger('target_id')->nullable();
            $t->json('old_values')->nullable();
            $t->json('new_values')->nullable();
            $t->string('ip', 45)->nullable();
            $t->text('user_agent')->nullable();
            $t->timestamp('created_at')->useCurrent();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('audit_logs');
    }
};
'@

Save-File "app/Models/AuditLog.php" @'
<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class AuditLog extends Model
{
    public $timestamps = false;
    protected $guarded = [];
    protected $casts = ['old_values' => 'array', 'new_values' => 'array'];

    public static function record(string $action, ?int $userId, ?Model $target = null, ?array $old = null, ?array $new = null): void
    {
        static::create([
            'user_id' => $userId,
            'action' => $action,
            'target_type' => $target ? class_basename($target) : null,
            'target_id' => $target?->getKey(),
            'old_values' => $old,
            'new_values' => $new,
            'ip' => request()->ip(),
            'user_agent' => request()->userAgent(),
        ]);
    }
}
'@

# Add audit calls to the existing controllers
function Add-Line($path, $before, $line) {
    $code = Get-Content $path -Raw
    if ($code.Contains($line)) { return }
    if (-not $code.Contains($before)) { Write-Warning "Not found in ${path}: $before"; return }
    Save-File $path $code.Replace($before, "$line`r`n        $before")
}

$auth = "app/Modules/Auth/Controllers/AuthController.php"
Add-Line $auth "return response()->json(['message' => 'Invalid login'], 401);" "\App\Models\AuditLog::record('login_failed', `$user?->id, null, null, ['email' => `$data['email']]);"
Add-Line $auth "return ['token' =>" "\App\Models\AuditLog::record('login', `$user->id);"
Add-Line $auth "return ['message' => 'Logged out'];" "\App\Models\AuditLog::record('logout', `$request->user()->id);"

$users = "app/Modules/Users/Controllers/UserController.php"
Add-Line $users "`$user->forceFill(" "`$old = (bool) `$user->is_active;"
Add-Line $users "return `$user;" "\App\Models\AuditLog::record(`$data['is_active'] ? 'user_on' : 'user_off', `$request->user()->id, `$user, ['is_active' => `$old], ['is_active' => (bool) `$data['is_active']]);"

$routes = Get-Content "routes/api.php" -Raw
if ($routes -notmatch "audit-logs") {
    $routes += @'

Route::get('v1/audit-logs', function (\Illuminate\Http\Request $r) {
    abort_unless($r->user()->hasRole('admin'), 403);
    return \App\Models\AuditLog::latest('id')->paginate(20);
})->middleware(['auth:sanctum', \App\Http\Middleware\EnsureUserIsActive::class]);
'@
    Save-File "routes/api.php" $routes
}

php artisan migrate