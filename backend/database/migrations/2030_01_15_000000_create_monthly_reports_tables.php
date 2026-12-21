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
        Schema::create('work_logs', function (Blueprint $t) {
            $t->id();
            $t->string('unit', 20)->index();
            $t->date('log_date')->index();
            $t->string('description', 500);
            $t->unsignedBigInteger('created_by')->nullable();
            $t->timestamps();
        });

        Schema::create('monthly_reports', function (Blueprint $t) {
            $t->id();
            $t->string('unit', 20);
            $t->string('report_month', 7);
            $t->string('submit_month', 7);
            $t->string('manager_name', 150);
            $t->string('phone', 30)->nullable();
            $t->longText('activities');
            $t->longText('challenges');
            $t->longText('next_plans');
            $t->longText('requests');
            $t->string('lunar_date', 200)->nullable();
            $t->string('sign_date', 200)->nullable();
            $t->string('signer_title', 150)->nullable();
            $t->string('signer_name', 150)->nullable();
            $t->string('status', 10)->default('draft');
            $t->unsignedBigInteger('created_by')->nullable();
            $t->timestamps();
            $t->unique(['unit', 'report_month']);
        });

        // Technicians write the reports. Viewers do not see them unless an admin allows it.
        foreach (['view', 'create', 'update'] as $action) {
            $p = Permission::firstOrCreate(['name' => "monthly.$action"]);
            foreach (Role::where('name', 'technician')->get() as $role) {
                $role->permissions()->syncWithoutDetaching($p->id);
            }
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('monthly_reports');
        Schema::dropIfExists('work_logs');
    }
};