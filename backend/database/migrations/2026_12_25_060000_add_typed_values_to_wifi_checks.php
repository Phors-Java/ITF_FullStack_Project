<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('wifi_check_items', function (Blueprint $table) {
            $table->string('input_type', 20)->default('status');
            $table->string('unit', 30)->nullable();
        });

        Schema::table('wifi_daily_checks', function (Blueprint $table) {
            $table->text('value')->nullable();
            $table->string('input_type', 20)->default('status');
            $table->string('unit', 30)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('wifi_daily_checks', function (Blueprint $table) {
            $table->dropColumn(['value', 'input_type', 'unit']);
        });

        Schema::table('wifi_check_items', function (Blueprint $table) {
            $table->dropColumn(['input_type', 'unit']);
        });
    }
};