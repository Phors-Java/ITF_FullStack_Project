<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('equipment', function (Blueprint $t) {
            $t->id();
            $t->string('floor');
            $t->string('name');
            $t->unsignedInteger('qty_total');
            $t->unsignedInteger('qty_broken')->default(0);
            $t->string('note')->nullable();
            $t->timestamps();
        });
        Schema::create('lab_items', function (Blueprint $t) {
            $t->id();
            $t->string('lab');
            $t->string('item');
            $t->unsignedInteger('qty_total');
            $t->unsignedInteger('qty_broken')->default(0);
            $t->string('note')->nullable();
            $t->timestamps();
        });
        Schema::create('speed_logs', function (Blueprint $t) {
            $t->id();
            $t->string('floor');
            $t->decimal('download_mbps', 8, 2);
            $t->decimal('upload_mbps', 8, 2);
            $t->unsignedInteger('ping_ms');
            $t->dateTime('measured_at');
            $t->string('note')->nullable();
            $t->timestamps();
        });
    }

    public function down(): void
    {
        foreach (['equipment', 'lab_items', 'speed_logs'] as $name) {
            Schema::dropIfExists($name);
        }
    }
};