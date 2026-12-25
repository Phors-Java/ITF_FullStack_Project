
<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('wifi_floors', function (Blueprint $table) {
            $table->id();
            $table->string('name', 100)->unique();
            $table->boolean('is_active')->default(true);
            $table->timestamps();
        });

        Schema::create('wifi_check_items', function (Blueprint $table) {
            $table->id();
            $table->unsignedBigInteger('floor_id');
            $table->string('name', 150);
            $table->text('description')->nullable();
            $table->unsignedInteger('sort_order')->default(0);
            $table->boolean('is_active')->default(true);
            $table->timestamps();

            $table->foreign('floor_id')
                ->references('id')
                ->on('wifi_floors')
                ->restrictOnDelete();

            $table->index(['floor_id', 'is_active']);
        });

        Schema::create('wifi_daily_checks', function (Blueprint $table) {
            $table->id();
            $table->unsignedBigInteger('floor_id');
            $table->unsignedBigInteger('check_item_id');

            // Keep the original floor name for historical reports.
            $table->string('floor_name', 100);
            $table->string('item_name', 150);

            $table->date('check_date');
            $table->string('shift', 20);
            $table->string('status', 20)->nullable();
            $table->text('note')->nullable();
            $table->string('inspector_name', 150)->nullable();
            $table->dateTime('checked_at')->nullable();

            $table->unsignedBigInteger('created_by')->nullable();
            $table->unsignedBigInteger('updated_by')->nullable();

            $table->timestamps();

            $table->foreign('floor_id')
                ->references('id')
                ->on('wifi_floors')
                ->restrictOnDelete();

            $table->foreign('check_item_id')
                ->references('id')
                ->on('wifi_check_items')
                ->restrictOnDelete();

            $table->unique(
                ['floor_id', 'check_item_id', 'check_date', 'shift'],
                'wifi_daily_check_unique'
            );

            $table->index(['floor_id', 'check_date', 'shift']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('wifi_daily_checks');
        Schema::dropIfExists('wifi_check_items');
        Schema::dropIfExists('wifi_floors');
    }
};
