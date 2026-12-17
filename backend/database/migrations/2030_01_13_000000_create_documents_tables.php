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
        Schema::create('documents_in', function (Blueprint $t) {
            $t->id();
            $t->string('bringer_name', 150);
            $t->string('phone', 20);
            $t->string('position', 100);
            $t->date('received_date')->index();
            $t->string('from_office', 150);
            $t->string('document_name', 200);
            $t->string('attachment_path')->nullable();
            $t->string('attachment_name', 150)->nullable();
            $t->unsignedInteger('attachment_size')->nullable();
            $t->unsignedBigInteger('created_by')->nullable();
            $t->timestamps();
        });

        Schema::create('documents_out', function (Blueprint $t) {
            $t->id();
            $t->string('document_name', 200);
            $t->string('category', 10);
            $t->string('recipient', 150);
            $t->string('phone', 20)->nullable();
            $t->string('sent_to', 150);
            $t->date('sent_date')->index();
            $t->date('received_date')->nullable();
            $t->string('status', 10)->default('pending');
            $t->unsignedBigInteger('created_by')->nullable();
            $t->timestamps();
        });

        // Documents may hold personal data: technicians use the module, viewers do not see it by default.
        foreach (['view', 'create', 'update'] as $action) {
            $p = Permission::firstOrCreate(['name' => "documents.$action"]);
            foreach (Role::where('name', 'technician')->get() as $role) {
                $role->permissions()->syncWithoutDetaching($p->id);
            }
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('documents_out');
        Schema::dropIfExists('documents_in');
    }
};