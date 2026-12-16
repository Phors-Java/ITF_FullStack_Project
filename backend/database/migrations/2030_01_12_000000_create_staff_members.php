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
        Schema::create('staff_members', function (Blueprint $t) {
            $t->id();
            $t->string('name', 150);
            $t->string('gender', 10);
            $t->string('position', 100)->index();
            $t->string('institution', 150)->nullable();
            $t->date('date_of_birth')->nullable();
            $t->string('phone', 20)->nullable();
            $t->string('email', 150)->nullable()->unique();
            $t->string('work_hours', 100)->nullable();
            $t->date('start_date')->nullable();
            $t->longText('photo')->nullable();
            $t->timestamps();
        });

        // Personal data: technicians may use the module, viewers do not see it by default.
        foreach (['view', 'create', 'update'] as $action) {
            $p = Permission::firstOrCreate(['name' => "staff.$action"]);
            foreach (Role::where('name', 'technician')->get() as $role) {
                $role->permissions()->syncWithoutDetaching($p->id);
            }
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('staff_members');
    }
};