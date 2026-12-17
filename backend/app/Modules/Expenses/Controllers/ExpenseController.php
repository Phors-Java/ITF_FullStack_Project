<?php

namespace App\Modules\Expenses\Controllers;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

class ExpenseController extends Controller
{
    private const COLUMNS = 'id, item_name, category, unit, quantity, price, ROUND(quantity * price, 2) as total, reason, purchase_date, buyer, shop_name, status, receipt_name, receipt_size, (receipt_path IS NOT NULL) as has_receipt, created_at';
    private const KEYS = ['item_name', 'category', 'unit', 'quantity', 'price', 'reason', 'purchase_date', 'buyer', 'shop_name', 'status'];
    private const MIME = [
        'pdf' => 'application/pdf',
        'jpg' => 'image/jpeg',
        'jpeg' => 'image/jpeg',
        'png' => 'image/png',
        'webp' => 'image/webp',
    ];

    private function can(Request $r, string $action): void
    {
        abort_unless($r->user()->hasPermission("expenses.$action"), 403);
    }

    private function raw(int $id)
    {
        return DB::table('expenses')->where('id', $id)->first() ?? abort(404);
    }

    private function find(int $id)
    {
        return DB::table('expenses')->selectRaw(self::COLUMNS)->where('id', $id)->first() ?? abort(404);
    }

    private function rules(): array
    {
        return [
            'item_name' => 'required|string|max:150',
            'category' => 'required|string|max:80',
            'unit' => 'required|string|max:30',
            'quantity' => 'required|numeric|decimal:0,2|min:0.01|max:100000',
            'price' => 'required|numeric|decimal:0,2|min:0|max:100000000',
            'reason' => 'required|string|max:255',
            'purchase_date' => 'required|date_format:Y-m-d|before_or_equal:tomorrow',
            'buyer' => 'required|string|max:150',
            'shop_name' => 'nullable|string|max:150',
            'status' => 'required|in:purchased,unpaid',
        ];
    }

    private function clean(array $input): array
    {
        $out = [];
        foreach (self::KEYS as $key) {
            $value = $input[$key] ?? null;
            $value = is_string($value) ? trim($value) : $value;
            $out[$key] = ($value === '' || $value === null) ? null : $value;
        }
        if (is_string($out['status'])) {
            $out['status'] = strtolower($out['status']);
        }

        return $out;
    }

    private function validated(Request $request): array
    {
        return Validator::make($this->clean($request->all()), $this->rules())->validate();
    }

    private function signatureOk(string $ext, string $path): bool
    {
        $head = (string) file_get_contents($path, false, null, 0, 12);

        return match (true) {
            $ext === 'pdf' => str_starts_with($head, '%PDF'),
            in_array($ext, ['jpg', 'jpeg'], true) => str_starts_with($head, "\xFF\xD8\xFF"),
            $ext === 'png' => str_starts_with($head, "\x89PNG"),
            $ext === 'webp' => substr($head, 0, 4) === 'RIFF' && substr($head, 8, 4) === 'WEBP',
            default => false,
        };
    }

    /** Validates and stores the receipt, returning the columns to save. */
    private function stored(Request $request): array
    {
        if (! $request->hasFile('receipt')) {
            return [];
        }
        $request->validate(['receipt' => 'file|max:5120|mimes:pdf,jpg,jpeg,png,webp']);
        $file = $request->file('receipt');
        $ext = strtolower((string) $file->getClientOriginalExtension());
        abort_unless(isset(self::MIME[$ext]), 422, 'This file type is not allowed');
        abort_unless($this->signatureOk($ext, $file->getRealPath()), 422, 'The file content does not match its type');

        $original = Arr::last(explode('/', str_replace('\\', '/', (string) $file->getClientOriginalName())));
        $name = preg_replace('/[\x00-\x1F\x7F\\\\\/:*?"<>|]+/u', '_', $original) ?? '';
        $name = Str::limit($name, 120, '');
        if ($name === '' || ! str_ends_with(strtolower($name), '.' . $ext)) {
            $name = Str::limit($name, 110, '') . '.' . $ext;
        }

        $path = Storage::disk('local')->putFileAs('receipts', $file, Str::uuid() . '.' . $ext);
        abort_unless($path, 500, 'Could not save the file');

        return ['receipt_path' => $path, 'receipt_name' => $name, 'receipt_size' => $file->getSize()];
    }

    private function discard(?string $path): void
    {
        if ($path && str_starts_with($path, 'receipts/')) {
            Storage::disk('local')->delete($path);
        }
    }

    public function index(Request $request)
    {
        $this->can($request, 'view');

        return DB::table('expenses')->selectRaw(self::COLUMNS)->orderByDesc('purchase_date')->orderByDesc('id')->get();
    }

    public function store(Request $request)
    {
        $this->can($request, 'create');
        $data = $this->validated($request);
        $file = $this->stored($request);

        try {
            $id = DB::table('expenses')->insertGetId($data + $file + ['created_by' => $request->user()->id, 'created_at' => now(), 'updated_at' => now()]);
        } catch (\Throwable $e) {
            $this->discard($file['receipt_path'] ?? null);
            throw $e;
        }
        AuditLog::record('expenses_created', $request->user()->id, null, null, ['id' => $id] + $data + Arr::only($file, ['receipt_name']));

        return response()->json($this->find($id), 201);
    }

    public function update(Request $request, int $id)
    {
        $this->can($request, 'update');
        $old = $this->raw($id);
        $data = $this->validated($request);

        $changes = $this->stored($request);
        if (! $changes && $request->boolean('remove_receipt')) {
            $changes = ['receipt_path' => null, 'receipt_name' => null, 'receipt_size' => null];
        }

        try {
            DB::table('expenses')->where('id', $id)->update($data + $changes + ['updated_at' => now()]);
        } catch (\Throwable $e) {
            $this->discard($changes['receipt_path'] ?? null);
            throw $e;
        }
        if ($changes && ! empty($old->receipt_path)) {
            $this->discard($old->receipt_path);
        }
        AuditLog::record('expenses_updated', $request->user()->id, null, Arr::except((array) $old, ['receipt_path']), ['id' => $id] + $data + Arr::only($changes, ['receipt_name']));

        return $this->find($id);
    }

    public function markPurchased(Request $request, int $id)
    {
        $this->can($request, 'update');
        $old = $this->raw($id);
        DB::table('expenses')->where('id', $id)->update(['status' => 'purchased', 'updated_at' => now()]);
        AuditLog::record('expenses_purchased', $request->user()->id, null, ['id' => $id, 'status' => $old->status], ['status' => 'purchased']);

        return $this->find($id);
    }

    public function destroy(Request $request, int $id)
    {
        abort_unless($request->user()->hasRole('admin'), 403);
        $old = $this->raw($id);
        DB::table('expenses')->where('id', $id)->delete();
        $this->discard($old->receipt_path);
        AuditLog::record('expenses_deleted', $request->user()->id, null, Arr::except((array) $old, ['receipt_path']));

        return ['message' => 'Deleted'];
    }

    public function receipt(Request $request, int $id)
    {
        $this->can($request, 'view');
        $row = $this->raw($id);
        $path = $row->receipt_path;
        abort_unless($path && Storage::disk('local')->exists($path), 404);

        $ext = strtolower(pathinfo($path, PATHINFO_EXTENSION));
        AuditLog::record('expenses_receipt_opened', $request->user()->id, null, null, ['id' => $id, 'file' => $row->receipt_name]);

        return response(Storage::disk('local')->get($path), 200, [
            'Content-Type' => self::MIME[$ext] ?? 'application/octet-stream',
            'Content-Disposition' => "attachment; filename=\"receipt.$ext\"; filename*=UTF-8''" . rawurlencode((string) $row->receipt_name),
            'X-Content-Type-Options' => 'nosniff',
            'Cache-Control' => 'private, no-store',
        ]);
    }

    public function import(Request $request)
    {
        $this->can($request, 'create');
        $request->validate(['rows' => 'required|array|min:1|max:500']);

        $created = 0;
        $skipped = [];
        foreach ($request->input('rows') as $index => $raw) {
            $row = is_array($raw) ? $raw : [];
            $number = (int) ($row['row'] ?? $index + 2);
            $data = $this->clean($row);

            $validator = Validator::make($data, $this->rules());
            if ($validator->fails()) {
                $skipped[] = ['row' => $number, 'name' => $data['item_name'], 'reason' => $validator->errors()->first()];
                continue;
            }

            $same = DB::table('expenses')
                ->where('item_name', $data['item_name'])->where('purchase_date', $data['purchase_date'])
                ->where('buyer', $data['buyer'])->where('quantity', $data['quantity'])->where('price', $data['price'])
                ->exists();
            if ($same) {
                $skipped[] = ['row' => $number, 'name' => $data['item_name'], 'reason' => 'Already exists (same item, date, buyer, quantity and price)'];
                continue;
            }

            DB::table('expenses')->insert($data + ['created_by' => $request->user()->id, 'created_at' => now(), 'updated_at' => now()]);
            $created++;
        }
        AuditLog::record('expenses_imported', $request->user()->id, null, null, ['created' => $created, 'skipped' => count($skipped)]);

        return ['created' => $created, 'skipped' => $skipped];
    }
}