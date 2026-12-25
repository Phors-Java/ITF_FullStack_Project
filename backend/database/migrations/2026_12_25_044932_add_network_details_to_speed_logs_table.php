
<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('speed_logs', function (Blueprint $table) {
            $table->string('subnet_mask', 50)->nullable();
            $table->string('ip_address', 50)->nullable();
            $table->string('gateway', 50)->nullable();
            $table->string('dns_server', 100)->nullable();
            $table->string('router_name', 150)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('speed_logs', function (Blueprint $table) {
            $table->dropColumn([
                'subnet_mask',
                'ip_address',
                'gateway',
                'dns_server',
                'router_name',
            ]);
        });
    }
};
