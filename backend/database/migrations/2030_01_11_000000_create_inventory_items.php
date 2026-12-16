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
        Schema::create('inventory_items', function (Blueprint $t) {
            $t->id();
            $t->string('name', 150);
            $t->string('category', 80)->index();
            $t->string('unit', 30)->nullable();
            $t->decimal('price', 12, 2)->default(0);
            $t->unsignedInteger('quantity')->default(0);
            $t->unsignedInteger('qty_in')->default(0);
            $t->unsignedInteger('qty_out')->default(0);
            $t->unsignedInteger('qty_new')->default(0);
            $t->date('purchase_date')->nullable();
            $t->string('status', 20)->default('available');
            $t->string('note')->nullable();
            $t->longText('image')->nullable();
            $t->timestamps();
        });

        foreach (['view', 'create', 'update'] as $action) {
            $p = Permission::firstOrCreate(['name' => "inventory.$action"]);
            $roles = $action === 'view' ? ['technician', 'viewer'] : ['technician'];
            foreach (Role::whereIn('name', $roles)->get() as $role) {
                $role->permissions()->syncWithoutDetaching($p->id);
            }
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('inventory_items');
    }
};