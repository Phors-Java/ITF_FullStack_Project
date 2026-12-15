if (-not (Test-Path "web/src/features/inspection/InspectionPage.jsx")) { Write-Error "Create InspectionPage.jsx first"; exit 1 }

function Read-File($path) { [IO.File]::ReadAllText((Join-Path (Get-Location).Path $path)) }
function Save-File($path, $text) {
    [IO.File]::WriteAllText((Join-Path (Get-Location).Path $path), $text, (New-Object Text.UTF8Encoding $false))
    Write-Host "Saved $path"
}
function Swap($code, $old, $new) {
    if (-not $code.Contains($old)) { Write-Warning "Not found: $old" }
    $code.Replace($old, $new)
}

Save-File "backend/database/migrations/2030_01_07_000000_add_inspections.php" @'
<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('equipment', fn (Blueprint $t) => $t->unsignedInteger('qty_repairable')->default(0));
        Schema::create('inspections', function (Blueprint $t) {
            $t->id();
            $t->foreignId('equipment_id')->constrained('equipment')->cascadeOnDelete();
            $t->foreignId('user_id')->constrained();
            $t->date('inspected_at');
            $t->unsignedInteger('qty_working');
            $t->unsignedInteger('qty_repairable');
            $t->unsignedInteger('qty_unrepairable');
            $t->string('note')->nullable();
            $t->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('inspections');
        Schema::table('equipment', fn (Blueprint $t) => $t->dropColumn('qty_repairable'));
    }
};
'@

$routes = Read-File "backend/routes/api.php"
if (-not $routes.Contains("v1/inspections")) {
    $routes = Swap $routes '$db(''equipment'')->selectRaw("floor, name, $sum")' '$db(''equipment'')->selectRaw(''floor, name, SUM(qty_total) total, SUM(qty_total - qty_repairable - qty_broken) working, SUM(qty_repairable) repairable, SUM(qty_broken) unrepairable'')'
    $routes += @'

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
'@
    Save-File "backend/routes/api.php" $routes
}

$path = "backend/app/Modules/Assets/Controllers/DataController.php"
$code = Read-File $path
if (-not $code.Contains("qty_repairable")) {
    $code = Swap $code "'name' => 'required|string|max:100'] + `$qty]" "'name' => 'required|string|max:100', 'qty_repairable' => 'required|integer|min:0'] + `$qty]"
    $code = Swap $code '$data = $request->validate($rules);' '$data = $request->validate($rules);
        abort_if(isset($data[''qty_repairable'']) && $data[''qty_repairable''] + $data[''qty_broken''] > $data[''qty_total''], 422, ''Broken quantity is more than total'');'
    Save-File $path $code
}

$app = Read-File "web/src/App.jsx"
if (-not $app.Contains("InspectionPage")) {
    $app = Swap $app "{ name: 'name', label: 'Equipment' }, ...qty]" "{ name: 'name', label: 'Equipment' }, n('qty_total', 'Total'), n('qty_repairable', 'Repairable'), n('qty_broken', 'Unrepairable'), { name: 'note', label: 'Note' }]"
    $app = Swap $app "tabs.push('Settings')" "tabs.push('Inspection', 'Settings')"
    $app = Swap $app "{tab === 'Users' &&" "{tab === 'Inspection' && <InspectionPage user={user} />}`r`n      {tab === 'Users' &&"
    Save-File "web/src/App.jsx" "import InspectionPage from './features/inspection/InspectionPage'`r`n$app"
}

Push-Location backend
php artisan migrate
Pop-Location