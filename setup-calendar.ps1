if (-not (Test-Path "backend/artisan")) { Write-Error "Run inside MSM"; exit 1 }

function Save-File($path, $text) {
    $full = Join-Path (Get-Location).Path $path
    New-Item -ItemType Directory -Force -Path (Split-Path $full) | Out-Null
    [IO.File]::WriteAllText($full, $text, (New-Object Text.UTF8Encoding $false))
    Write-Host "Saved $path"
}

Save-File "backend/database/migrations/2030_01_06_000000_create_events_table.php" @'
<?php

use App\Models\Permission;
use App\Models\Role;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('events', function (Blueprint $t) {
            $t->id();
            $t->string('title');
            $t->date('event_date');
            $t->date('due_date');
            $t->string('status')->default('planned');
            $t->string('note')->nullable();
            $t->timestamps();
        });

        foreach (['view', 'create', 'update'] as $action) {
            $p = Permission::firstOrCreate(['name' => "events.$action"]);
            $roles = $action === 'view' ? ['technician', 'viewer'] : ['technician'];
            foreach (Role::whereIn('name', $roles)->get() as $role) {
                $role->permissions()->syncWithoutDetaching($p->id);
            }
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('events');
    }
};
'@

$path = "backend/app/Modules/Assets/Controllers/DataController.php"
$code = Get-Content $path -Raw
if (-not $code.Contains("'events' =>")) {
    $entry = @'
'events' => ['events', 'events', [
                'title' => 'required|string|max:255',
                'event_date' => 'required|date',
                'due_date' => 'required|date',
                'status' => 'required|in:planned,designing,done',
                'note' => 'nullable|string|max:255',
            ]],
            'speed' => ['speed_logs',
'@
    Save-File $path $code.Replace("'speed' => ['speed_logs',", $entry.TrimEnd())
}

Save-File "web/src/features/events/Reminders.jsx" @'
import { useEffect, useState } from 'react'
import { api } from '../../shared/api/client'

export default function Reminders({ tab }) {
  const [due, setDue] = useState([])

  useEffect(() => {
    const limit = new Date(Date.now() + 3 * 864e5).toLocaleDateString('en-CA')
    api('/data/events')
      .then(rows => setDue(rows.filter(e => e.status !== 'done' && e.due_date <= limit)))
      .catch(() => {})
  }, [tab])

  if (!due.length) return null
  return (
    <div className="alert alert-warning">
      <strong>Deadlines soon or overdue:</strong>
      {due.map(e => <div key={e.id}>{e.title} ({e.due_date})</div>)}
    </div>
  )
}
'@

$app = Get-Content "web/src/App.jsx" -Raw
if (-not $app.Contains("Reminders")) {
    $page = @'
const pages = {
  Calendar: { resource: 'events', fields: [{ name: 'title', label: 'Title' }, { name: 'event_date', label: 'Event date', type: 'date' }, { name: 'due_date', label: 'Poster deadline', type: 'date' }, { name: 'status', label: 'Status', options: ['planned', 'designing', 'done'] }, { name: 'note', label: 'Note' }] },
'@
    $app = "import Reminders from './features/events/Reminders'`r`n" + $app
    $app = $app.Replace("const pages = {", $page.TrimEnd())
    $app = $app.Replace('<ul className="nav nav-tabs">', "<Reminders tab={tab} />`r`n      <ul className=`"nav nav-tabs`">")
    Save-File "web/src/App.jsx" $app
}

Push-Location backend
php artisan migrate
Pop-Location