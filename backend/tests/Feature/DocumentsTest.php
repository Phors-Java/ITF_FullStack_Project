<?php

namespace Tests\Feature;

use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\ApiTestCase;

class DocumentsTest extends ApiTestCase
{
    private const API = '/api/v1/documents';
    private const PDF = "%PDF-1.4\n1 0 obj<<>>endobj\n%%EOF";

    private function incoming(array $o = []): array
    {
        return $o + ['bringer_name' => 'Sok Dara', 'phone' => '012 345 678', 'position' => 'Clerk', 'received_date' => '2026-12-15', 'from_office' => 'Registrar', 'document_name' => 'Exam report'];
    }

    private function outgoing(array $o = []): array
    {
        return $o + ['document_name' => 'Schedule', 'category' => 'faculty', 'recipient' => 'Dr. Chan', 'sent_to' => 'Faculty of IT', 'sent_date' => '2026-12-14', 'status' => 'pending'];
    }

    private function pdf(string $name = 'report.pdf'): UploadedFile
    {
        return UploadedFile::fake()->createWithContent($name, self::PDF);
    }

    private function technician(): string
    {
        return $this->token($this->makeUser('technician', ['documents.view', 'documents.create', 'documents.update']));
    }

    public function test_access_follows_permissions_and_only_admin_deletes(): void
    {
        $none = $this->token($this->makeUser('guest'));
        $viewer = $this->token($this->makeUser('viewer', ['documents.view']));
        $tech = $this->technician();
        $admin = $this->token($this->makeUser('admin'));

        $this->using($none)->getJson(self::API . '/in')->assertForbidden();
        $this->using($none)->getJson(self::API . '/out')->assertForbidden();
        $this->using($viewer)->getJson(self::API . '/in')->assertOk();
        $this->using($viewer)->postJson(self::API . '/out', $this->outgoing())->assertForbidden();
        $this->using($viewer)->getJson(self::API . '/unknown')->assertNotFound();

        $id = $this->using($tech)->postJson(self::API . '/out', $this->outgoing())->assertCreated()->json('id');
        $this->using($tech)->deleteJson(self::API . "/out/$id")->assertForbidden();
        $this->using($admin)->deleteJson(self::API . "/out/$id")->assertOk();

        $this->assertDatabaseMissing('documents_out', ['id' => $id]);
        $this->assertDatabaseHas('audit_logs', ['action' => 'documents_out_deleted']);
    }

    public function test_bad_values_are_rejected(): void
    {
        $tech = $this->technician();

        $badIncoming = [
            ['bringer_name' => ''], ['phone' => 'abc'], ['phone' => ''], ['position' => ''], ['from_office' => ''],
            ['document_name' => ''], ['received_date' => '15/12/2026'], ['received_date' => '2999-01-01'],
        ];
        foreach ($badIncoming as $change) {
            $this->using($tech)->postJson(self::API . '/in', $this->incoming($change))->assertUnprocessable();
        }

        $badOutgoing = [
            ['category' => 'shop'], ['status' => 'maybe'], ['recipient' => ''], ['sent_to' => ''], ['phone' => 'abc'],
            ['sent_date' => '2999-01-01'], ['received_date' => '2026-12-01'],
        ];
        foreach ($badOutgoing as $change) {
            $this->using($tech)->postJson(self::API . '/out', $this->outgoing($change))->assertUnprocessable();
        }

        $this->using($tech)->postJson(self::API . '/out', $this->outgoing(['phone' => '', 'received_date' => '2026-12-15']))->assertCreated();
        $this->assertSame(0, DB::table('documents_in')->count());
    }

    public function test_attachments_are_checked_stored_privately_and_downloaded_with_permission(): void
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
            $this->using($tech)->post(self::API . '/in', $this->incoming(['attachment' => $bad]), $json)->assertUnprocessable();
        }
        $this->assertSame(0, DB::table('documents_in')->count());

        $id = $this->using($tech)->post(self::API . '/in', $this->incoming(['attachment' => $this->pdf('របាយការណ៍.pdf')]), $json)->assertCreated()->json('id');
        $row = DB::table('documents_in')->find($id);
        $this->assertSame('របាយការណ៍.pdf', $row->attachment_name);
        Storage::disk('local')->assertExists($row->attachment_path);

        $list = $this->using($tech)->getJson(self::API . '/in')->assertOk()->json();
        $this->assertArrayNotHasKey('attachment_path', $list[0]);

        $res = $this->using($tech)->get(self::API . "/in/$id/file")->assertOk()->assertHeader('X-Content-Type-Options', 'nosniff');
        $this->assertSame(self::PDF, $res->getContent());
        $this->using($none)->get(self::API . "/in/$id/file")->assertForbidden();
    }

    public function test_replacing_removing_and_deleting_clean_up_the_files(): void
    {
        Storage::fake('local');
        $json = ['Accept' => 'application/json'];
        $tech = $this->technician();
        $admin = $this->token($this->makeUser('admin'));

        $id = $this->using($tech)->post(self::API . '/in', $this->incoming(['attachment' => $this->pdf()]), $json)->assertCreated()->json('id');
        $first = DB::table('documents_in')->find($id)->attachment_path;

        $this->using($tech)->post(self::API . "/in/$id", $this->incoming(['document_name' => 'Updated', 'attachment' => $this->pdf('new.pdf')]), $json)->assertOk();
        $second = DB::table('documents_in')->find($id)->attachment_path;
        $this->assertNotSame($first, $second);
        Storage::disk('local')->assertMissing($first);
        Storage::disk('local')->assertExists($second);

        $this->using($tech)->post(self::API . "/in/$id", $this->incoming(['document_name' => 'Kept']), $json)->assertOk();
        $this->assertSame($second, DB::table('documents_in')->find($id)->attachment_path);

        $this->using($tech)->post(self::API . "/in/$id", $this->incoming(['remove_attachment' => '1']), $json)->assertOk();
        $this->assertNull(DB::table('documents_in')->find($id)->attachment_path);
        Storage::disk('local')->assertMissing($second);

        $again = $this->using($tech)->post(self::API . '/in', $this->incoming(['attachment' => $this->pdf()]), $json)->assertCreated()->json('id');
        $path = DB::table('documents_in')->find($again)->attachment_path;
        $this->using($admin)->deleteJson(self::API . "/in/$again")->assertOk();
        Storage::disk('local')->assertMissing($path);
    }

    public function test_marking_an_outgoing_document_done_sets_the_receipt_date(): void
    {
        $tech = $this->technician();
        $viewer = $this->token($this->makeUser('viewer', ['documents.view']));
        $id = $this->using($tech)->postJson(self::API . '/out', $this->outgoing())->assertCreated()->json('id');

        $this->using($viewer)->patchJson(self::API . "/out/$id/done")->assertForbidden();
        $this->using($tech)->patchJson(self::API . "/out/$id/done")->assertOk()->assertJsonPath('status', 'done');
        $this->assertNotNull(DB::table('documents_out')->find($id)->received_date);

        $this->using($tech)->patchJson(self::API . '/out/99999/done')->assertNotFound();
    }
}