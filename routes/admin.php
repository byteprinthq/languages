<?php

use Illuminate\Support\Facades\Route;
use Languages\OwnerController;

// /api/admin/extensions/languages: administrators only, the panel sees to that.
Route::get('/', [OwnerController::class, 'index']);
Route::patch('/choices', [OwnerController::class, 'settings']);
Route::post('/everybody', [OwnerController::class, 'everybody']);
Route::delete('/everybody', [OwnerController::class, 'undo']);
Route::post('/added', [OwnerController::class, 'add']);
Route::delete('/added/{code}', [OwnerController::class, 'remove'])->where('code', '[a-z]{2}');
Route::prefix('/texts/{code}')->where(['code' => '[a-z]{2}'])->group(function (): void {
    Route::get('/', [OwnerController::class, 'texts']);
    Route::put('/', [OwnerController::class, 'write']);
    Route::get('/file', [OwnerController::class, 'export']);
    Route::post('/file', [OwnerController::class, 'import']);
});
