<?php

namespace Tests\Feature;

use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\ApiTestCase;

class ExpensesTest extends ApiTestCase
{
    private const API = '/api/v1/expenses';
    private const PDF = "%PDF-1.4\n1 0 obj<<>>endobj\n%%EOF";

    private function valid(array $o = []): array
    {
        return $o + [
            'item_name' => 'A4 paper', 'category' => 'Office supplies', 'unit' => 'box', 'quantity' => 2, 'price' => 12.5,
            'reason' => 'Monthly printing', 'purchase_date' => '2026-12-15', 'buyer' => 'Sok Dara', 'shop_name' => 'Pen Shop', 'status' => 'purchased',
        ];
    }

    private function pdf(string $name = 'receipt.pdf'): UploadedFile
    {
        return UploadedFile::fake()->createWithContent($name, self::PDF);
    }

    private function technician(): string
    {
        return $this->token($this->makeUser('technician', ['expenses.view', 'expenses.create', 'expenses.update']));
    }

    public function test_access_follows_permissions_and_only_admin_deletes(): void
    {
        $none = $this->token($this->makeUser('guest'));
        $viewer = $this->token($this->makeUser('viewer', ['expenses.view']));
        $tech = $this->technician();
        $admin = $this->token($this->makeUser('admin'));

        $this->using($none)->getJson(self::API)->assertForbidden();
        $this->using($viewer)->getJson(self::API)->assertOk();
        $this->using($viewer)->postJson(self::API, $this->valid())->assertForbidden();

        $id = $this->using($tech)->postJson(self::API, $this->valid())->assertCreated()->json('id');
        $this->using($tech)->deleteJson(self::API . "/$id")->assertForbidden();
        $this->using($admin)->deleteJson(self::API . "/$id")->assertOk();

        $this->assertDatabaseMissing('expenses', ['id' => $id]);
        $this->assertDatabaseHas('audit_logs', ['action' => 'expenses_deleted']);
    }

    public function test_the_list_calculates_totals_and_hides_the_file_path(): void
    {
        $tech = $this->technician();
        $this->using($tech)->postJson(self::API, $this->valid())->assertCreated();
        $this->using($tech)->postJson(self::API, $this->valid(['item_name' => 'Cable', 'quantity' => 3, 'price' => 2.5, 'purchase_date' => '2026-12-10', 'status' => 'unpaid']))->assertCreated();

        $list = $this->using($tech)->getJson(self::API)->assertOk()->json();

        $this->assertCount(2, $list);
        $this->assertSame('A4 paper', $list[0]['item_name']);
        $this->assertEqualsWithDelta(25.0, (float) $list[0]['total'], 0.001);
        $this->assertEqualsWithDelta(7.5, (float) $list[1]['total'], 0.001);
        $this->assertArrayNotHasKey('receipt_path', $list[0]);
    }

    public function test_bad_values_are_rejected(): void
    {
        $tech = $this->technician();
        $bad = [
            ['item_name' => ''], ['category' => ''], ['unit' => ''], ['reason' => ''], ['buyer' => ''],
            ['quantity' => 0], ['quantity' => -1], ['quantity' => 'abc'], ['quantity' => 1.234], ['quantity' => 100001],
            ['price' => -1], ['price' => 1.234], ['price' => 100000001],
            ['status' => 'maybe'], ['purchase_date' => '15/12/2026'], ['purchase_date' => '2999-01-01'],
        ];
        foreach ($bad as $change) {
            $this->using($tech)->postJson(self::API, $this->valid($change))->assertUnprocessable();
        }
        $this->assertSame(0, DB::table('expenses')->count());

        $this->using($tech)->postJson(self::API, $this->valid(['price' => 0, 'shop_name' => '']))->assertCreated();
        $this->assertEquals(0, (float) DB::table('expenses')->first()->price);
        $this->assertNull(DB::table('expenses')->first()->shop_name);
    }

    public function test_receipts_are_checked_stored_privately_and_downloaded_with_permission(): void
    {
        Storage::fake('local');
        $json = ['Accept' => 'application/json'];
        $tech = $this->technician();
        $none = $this->token($this->makeUser('guest'));

        foreach ([
            UploadedFile::fake()->createWithContent('run.exe', 'MZ program'),
            UploadedFile::fake()->createWithContent('fake.pdf', '<html><script>alert(1)</script></html>'),
            UploadedFile::fake()->createWithContent('big.pdf', self::PDF . str_repeat('a', 5300 * 1024)),
        ] as $bad) {
            $this->using($tech)->post(self::API, $this->valid(['receipt' => $bad]), $json)->assertUnprocessable();
        }
        $this->assertSame(0, DB::table('expenses')->count());

        $id = $this->using($tech)->post(self::API, $this->valid(['receipt' => $this->pdf('invoice.pdf')]), $json)->assertCreated()->json('id');
        $row = DB::table('expenses')->find($id);
        $this->assertSame('invoice.pdf', $row->receipt_name);
        Storage::disk('local')->assertExists($row->receipt_path);

        $res = $this->using($tech)->get(self::API . "/$id/receipt")->assertOk()->assertHeader('X-Content-Type-Options', 'nosniff');
        $this->assertSame(self::PDF, $res->getContent());
        $this->using($none)->get(self::API . "/$id/receipt")->assertForbidden();
    }

    public function test_replacing_removing_and_deleting_clean_up_the_files(): void
    {
        Storage::fake('local');
        $json = ['Accept' => 'application/json'];
        $tech = $this->technician();
        $admin = $this->token($this->makeUser('admin'));

        $id = $this->using($tech)->post(self::API, $this->valid(['receipt' => $this->pdf()]), $json)->assertCreated()->json('id');
        $first = DB::table('expenses')->find($id)->receipt_path;

        $this->using($tech)->post(self::API . "/$id", $this->valid(['reason' => 'Updated', 'receipt' => $this->pdf('new.pdf')]), $json)->assertOk();
        $second = DB::table('expenses')->find($id)->receipt_path;
        $this->assertNotSame($first, $second);
        Storage::disk('local')->assertMissing($first);
        Storage::disk('local')->assertExists($second);

        $this->using($tech)->post(self::API . "/$id", $this->valid(['reason' => 'Kept']), $json)->assertOk();
        $this->assertSame($second, DB::table('expenses')->find($id)->receipt_path);

        $this->using($tech)->post(self::API . "/$id", $this->valid(['remove_receipt' => '1']), $json)->assertOk();
        $this->assertNull(DB::table('expenses')->find($id)->receipt_path);
        Storage::disk('local')->assertMissing($second);

        $again = $this->using($tech)->post(self::API, $this->valid(['receipt' => $this->pdf()]), $json)->assertCreated()->json('id');
        $path = DB::table('expenses')->find($again)->receipt_path;
        $this->using($admin)->deleteJson(self::API . "/$again")->assertOk();
        Storage::disk('local')->assertMissing($path);
    }

    public function test_an_unpaid_expense_can_be_marked_as_purchased(): void
    {
        $tech = $this->technician();
        $viewer = $this->token($this->makeUser('viewer', ['expenses.view']));
        $id = $this->using($tech)->postJson(self::API, $this->valid(['status' => 'unpaid']))->assertCreated()->json('id');

        $this->using($viewer)->patchJson(self::API . "/$id/purchased")->assertForbidden();
        $this->using($tech)->patchJson(self::API . "/$id/purchased")->assertOk()->assertJsonPath('status', 'purchased');
        $this->assertDatabaseHas('expenses', ['id' => $id, 'status' => 'purchased']);

        $this->using($tech)->patchJson(self::API . '/99999/purchased')->assertNotFound();
    }

    public function test_import_adds_good_rows_and_reports_the_rest(): void
    {
        $tech = $this->technician();
        $viewer = $this->token($this->makeUser('viewer', ['expenses.view']));
        $this->using($tech)->postJson(self::API, $this->valid())->assertCreated();

        $two = $this->valid(['item_name' => 'Row two']);
        $rows = [
            ['row' => 2] + $two,
            ['row' => 3] + $this->valid(['item_name' => 'Bad status', 'status' => 'maybe']),
            ['row' => 4] + $this->valid(),
            ['row' => 5] + $two,
            ['row' => 6] + $this->valid(['item_name' => 'Negative', 'price' => -5]),
            ['row' => 7] + $this->valid(['item_name' => 'Row seven', 'shop_name' => null]),
        ];

        $this->using($viewer)->postJson(self::API . '/import', ['rows' => $rows])->assertForbidden();
        $res = $this->using($tech)->postJson(self::API . '/import', ['rows' => $rows])->assertOk();

        $this->assertEquals(2, $res->json('created'));
        $this->assertEquals([3, 4, 5, 6], array_column($res->json('skipped'), 'row'));
        $this->assertDatabaseHas('expenses', ['item_name' => 'Row seven']);
        $this->assertDatabaseMissing('expenses', ['item_name' => 'Bad status']);
        $this->assertDatabaseHas('audit_logs', ['action' => 'expenses_imported']);

        $this->using($tech)->postJson(self::API . '/import', ['rows' => []])->assertUnprocessable();
        $this->using($tech)->postJson(self::API . '/import', ['rows' => array_fill(0, 501, $this->valid())])->assertUnprocessable();
    }
}