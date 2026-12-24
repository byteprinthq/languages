<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /** Only what an owner writes. Our own texts stay in the files. */
    public function up(): void
    {
        Schema::create('langs_texts', function (Blueprint $table): void {
            $table->id();
            $table->char('language', 2);
            $table->char('hash', 64);
            $table->text('source');
            $table->text('text');
            $table->unique(['language', 'hash']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('langs_texts');
    }
};
