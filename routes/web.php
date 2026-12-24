<?php

use Illuminate\Support\Facades\Route;
use Languages\WordsController;

// /extensions/languages. Open for everybody: the sign-in page speaks the visitor's language too.
Route::get('/words/{code}-{revision}.js', [WordsController::class, 'words'])->where(['code' => '[a-z]{2}', 'revision' => '[a-f0-9]{16}']);
