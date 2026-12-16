<?php

namespace App\Modules\Inventory\Controllers;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;

class InventoryController extends Controller
{
    private const SELECT = '*, (quantity + qty_in) as total_qty, (quantity + qty_in - qty_out) as remaining, ((quantity + qty_in) * price) as total_value';

    private function can(Request $r, string $action): void
    {
        abort_unless($r->user()->hasPermission("inventory.$action"), 403);
    }

    private function rules(): array
    {
        return [
            'name' => 'required|string|max:150',
            'category' => 'required|string|max:80',
            'unit' => 'nullable|string|max:30',
            'price' => 'required|numeric|min:0|max:1000000000',
            'quantity' => 'required|integer|min:0|max:10000000',
            'qty_in' => 'required|integer|min:0|max:10000000',
            'qty_out' => 'required|integer|min:0|max:10000000',
            'qty_new' => 'required|integer|min:0|max:10000000',
            'purchase_date' => 'nullable|date',
            'status' => 'required|in:available,low,out,damaged',
            'note' => 'nullable|string|max:255',
            'image' => ['nullable', 'string', 'max:700000', 'regex:#^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$#'],
        ];
    }

    private function check(array $d): void
    {
        abort_if($d['qty_out'] > $d['quantity'] + $d['qty_in'], 422, 'Issued quantity is more than the total quantity');
        if (! empty($d['image'])) {
            $binary = base64_decode(substr($d['image'], strpos($d['image'], ',') + 1), true);
            $info = $binary ? @getimagesizefromstring($binary) : false;
            abort_unless($info && in_array($info['mime'], ['image/png', 'image/jpeg', 'image/webp'], true), 422, 'Invalid image');
        }
    }

    private function find(int $id)
    {
        return DB::table('inventory_items')->selectRaw(self::SELECT)->where('id', $id)->first() ?? abort(404);
    }

    public function index(Request $request)
    {
        $this->can($request, 'view');

        return DB::table('inventory_items')->selectRaw(self::SELECT)->orderBy('name')->get();
    }

    public function store(Request $request)
    {
        $this->can($request, 'create');
        $data = $request->validate($this->rules());
        $this->check($data);
        $id = DB::table('inventory_items')->insertGetId($data + ['created_at' => now(), 'updated_at' => now()]);
        AuditLog::record('inventory_item_created', $request->user()->id, null, null, ['id' => $id] + Arr::except($data, ['image']));

        return response()->json($this->find($id), 201);
    }

    public function update(Request $request, int $id)
    {
        $this->can($request, 'update');
        $old = $this->find($id);
        $data = $request->validate($this->rules());
        $this->check($data);
        DB::table('inventory_items')->where('id', $id)->update($data + ['updated_at' => now()]);
        AuditLog::record('inventory_item_updated', $request->user()->id, null, Arr::except((array) $old, ['image']), ['id' => $id] + Arr::except($data, ['image']));

        return $this->find($id);
    }

    public function move(Request $request, int $id)
    {
        $this->can($request, 'update');
        $item = $this->find($id);
        $data = $request->validate([
            'type' => 'required|in:in,out',
            'quantity' => 'required|integer|min:1|max:10000000',
            'purchase_date' => 'nullable|date',
            'price' => 'nullable|numeric|min:0|max:1000000000',
        ]);

        if ($data['type'] === 'out') {
            abort_if($data['quantity'] > $item->remaining, 422, 'Not enough stock remaining');
            $changes = ['qty_out' => $item->qty_out + $data['quantity']];
        } else {
            $changes = [
                'qty_in' => $item->qty_in + $data['quantity'],
                'qty_new' => $data['quantity'],
                'purchase_date' => $data['purchase_date'] ?? now('Asia/Phnom_Penh')->toDateString(),
            ];
            if (isset($data['price'])) {
                $changes['price'] = $data['price'];
            }
        }

        DB::table('inventory_items')->where('id', $id)->update($changes + ['updated_at' => now()]);
        AuditLog::record('inventory_stock_' . $data['type'], $request->user()->id, null, ['id' => $id, 'name' => $item->name], $data);

        return $this->find($id);
    }

    public function destroy(Request $request, int $id)
    {
        abort_unless($request->user()->hasRole('admin'), 403);
        $old = $this->find($id);
        DB::table('inventory_items')->where('id', $id)->delete();
        AuditLog::record('inventory_item_deleted', $request->user()->id, null, Arr::except((array) $old, ['image']));

        return ['message' => 'Deleted'];
    }
}