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