<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Kept apart from the "settings" table, because GET /branding publishes every row of that table.
        Schema::create('report_defaults', function (Blueprint $t) {
            $t->string('unit', 20)->primary();
            $t->string('manager_name', 150)->nullable();
            $t->string('phone', 30)->nullable();
            $t->string('signer_title', 150)->nullable();
            $t->string('signer_name', 150)->nullable();
            $t->timestamp('updated_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('report_defaults');
    }
};