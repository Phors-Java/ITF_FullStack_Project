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
        Schema::create('expenses', function (Blueprint $t) {
            $t->id();
            $t->string('item_name', 150);
            $t->string('category', 80)->index();
            $t->string('unit', 30);
            $t->decimal('quantity', 10, 2);
            $t->decimal('price', 12, 2);
            $t->string('reason', 255);
            $t->date('purchase_date')->index();
            $t->string('buyer', 150);
            $t->string('shop_name', 150)->nullable();
            $t->string('status', 10)->default('purchased')->index();
            $t->string('receipt_path')->nullable();
            $t->string('receipt_name', 150)->nullable();
            $t->unsignedInteger('receipt_size')->nullable();
            $t->unsignedBigInteger('created_by')->nullable();
            $t->timestamps();
        });

        // Financial data: technicians use the module, viewers do not see it by default.
        foreach (['view', 'create', 'update'] as $action) {
            $p = Permission::firstOrCreate(['name' => "expenses.$action"]);
            foreach (Role::where('name', 'technician')->get() as $role) {
                $role->permissions()->syncWithoutDetaching($p->id);
            }
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('expenses');
    }
};