<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('repair_tickets', function (Blueprint $t) {
            $t->id();
            $t->string('requester_type');
            $t->string('requester_name');
            $t->string('gender')->nullable();
            $t->string('department')->nullable();
            $t->string('faculty')->nullable();
            $t->string('academic_year')->nullable();
            $t->string('room')->nullable();
            $t->string('item_name');
            $t->text('issue');
            $t->string('status')->default('pending');
            $t->date('received_at');
            $t->date('completed_at')->nullable();
            $t->date('returned_at')->nullable();
            $t->foreignId('technician_id')->constrained('users');
            $t->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('repair_tickets');
    }
};