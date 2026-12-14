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