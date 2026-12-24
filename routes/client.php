<?php

use Illuminate\Support\Facades\Route;
use Languages\WordsController;

// /api/client/extensions/languages: the own account.
Route::put('/mine', [WordsController::class, 'choose']);
