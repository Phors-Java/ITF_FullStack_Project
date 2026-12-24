
<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('lab_checklists', function (Blueprint $table) {
            $table->id();

            // Lab room
            $table->string('lab', 20);

            // Inspection date and inspector
            $table->date('checklist_date');
            $table->string('inspector_name', 150);

            // Checklist results for morning, afternoon and evening
            // Stores all 15 checklist items and their shift statuses
            $table->json('checklist_data');

            // Room cleanliness status for each shift
            $table->json('cleanliness')->nullable();

            // Issue information
            $table->text('issue_description')->nullable();

            // Evidence image URLs stored on Cloudinary
            $table->json('evidence_urls')->nullable();

            // Inspector signatures
            $table->json('signatures')->nullable();

            $table->timestamps();

            // Indexes for searching reports
            $table->index(['lab', 'checklist_date']);
            $table->index('checklist_date');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('lab_checklists');
    }
};
