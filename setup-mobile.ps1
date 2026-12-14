if (-not (Test-Path "backend/artisan")) { Write-Error "Run inside MSM"; exit 1 }
if (-not (Test-Path "mobile/pubspec.yaml")) { flutter create mobile }

Push-Location mobile
flutter pub add http flutter_secure_storage
Remove-Item "test/widget_test.dart" -ErrorAction SilentlyContinue

$code = @'
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;

const base = String.fromEnvironment('API', defaultValue: 'http://10.0.2.2:8000/api/v1');
const storage = FlutterSecureStorage();
final nav = GlobalKey<NavigatorState>();

void open(Widget page) => nav.currentState!
    .pushAndRemoveUntil(MaterialPageRoute(builder: (_) => page), (_) => false);

Future<dynamic> api(String path, {String method = 'GET', Map? body}) async {
  final token = await storage.read(key: 'token');
  final req = http.Request(method, Uri.parse('$base$path'));
  req.headers.addAll({
    'Accept': 'application/json',
    'Content-Type': 'application/json',
    if (token != null) 'Authorization': 'Bearer $token',
  });
  if (body != null) req.body = jsonEncode(body);
  final res = await http.Response.fromStream(
      await req.send().timeout(const Duration(seconds: 15)));
  if (res.statusCode == 401 && token != null) {
    await storage.delete(key: 'token');
    open(const LoginPage());
  }
  final data = jsonDecode(res.body);
  if (res.statusCode >= 400) throw data['message'] ?? 'Request failed';
  return data;
}

void toast(BuildContext c, Object e) =>
    ScaffoldMessenger.of(c).showSnackBar(SnackBar(content: Text('$e')));

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final token = await storage.read(key: 'token');
  runApp(MaterialApp(
    title: 'Campus IT',
    navigatorKey: nav,
    theme: ThemeData(colorSchemeSeed: Colors.blue),
    darkTheme: ThemeData(colorSchemeSeed: Colors.blue, brightness: Brightness.dark),
    home: token == null ? const LoginPage() : const HomePage(),
  ));
}

class LoginPage extends StatefulWidget {
  const LoginPage({super.key});
  @override
  State<LoginPage> createState() => _LoginState();
}

class _LoginState extends State<LoginPage> {
  final email = TextEditingController();
  final password = TextEditingController();

  Future<void> login() async {
    try {
      final data = await api('/auth/login',
          method: 'POST', body: {'email': email.text.trim(), 'password': password.text});
      await storage.write(key: 'token', value: data['token']);
      open(const HomePage());
    } catch (e) {
      if (mounted) toast(context, e);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Campus IT Login')),
        body: ListView(padding: const EdgeInsets.all(24), children: [
          TextField(controller: email, keyboardType: TextInputType.emailAddress,
              decoration: const InputDecoration(labelText: 'Email')),
          TextField(controller: password, obscureText: true,
              decoration: const InputDecoration(labelText: 'Password')),
          const SizedBox(height: 24),
          FilledButton(onPressed: login, child: const Text('Sign in')),
        ]),
      );
}

class HomePage extends StatefulWidget {
  const HomePage({super.key});
  @override
  State<HomePage> createState() => _HomeState();
}

class _HomeState extends State<HomePage> {
  int tab = 0;
  late Future<dynamic> rows = fetch();

  Future<dynamic> fetch() => api(tab == 0 ? '/repairs' : '/data/labs');
  void reload() => setState(() {
        rows = fetch();
      });

  Future<void> save(String path, String method, [Map? body]) async {
    try {
      await api(path, method: method, body: body);
      if (mounted) reload();
    } catch (e) {
      if (mounted) toast(context, e);
    }
  }

  Future<void> editBroken(Map r) async {
    final input = TextEditingController(text: '${r['qty_broken']}');
    final value = await showDialog<int>(
      context: context,
      builder: (c) => AlertDialog(
        title: Text('${r['lab']} ${r['item']}: broken'),
        content: TextField(controller: input, keyboardType: TextInputType.number),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(c, int.tryParse(input.text)),
              child: const Text('Save')),
        ],
      ),
    );
    if (value == null) return;
    await save('/data/labs/${r['id']}', 'PUT', {
      'lab': r['lab'], 'item': r['item'], 'qty_total': r['qty_total'],
      'qty_broken': value, 'note': r['note'],
    });
  }

  Widget tile(Map r) {
    if (tab == 1) {
      return ListTile(
        title: Text('${r['lab']} - ${r['item']}'),
        subtitle: Text('Total ${r['qty_total']}, broken ${r['qty_broken']}'),
        trailing: const Icon(Icons.edit),
        onTap: () => editBroken(r),
      );
    }
    return ListTile(
      title: Text('${r['requester_name']} - ${r['item_name']}'),
      subtitle: Text('${r['issue']} (${r['status']})'),
      trailing: r['status'] == 'pending'
          ? TextButton(
              onPressed: () => save('/repairs/${r['id']}/complete', 'PATCH'),
              child: const Text('Complete'))
          : null,
    );
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Campus IT'), actions: [
          IconButton(icon: const Icon(Icons.refresh), onPressed: reload),
          IconButton(
              icon: const Icon(Icons.logout),
              onPressed: () async {
                try {
                  await api('/auth/logout', method: 'POST');
                } catch (_) {}
                await storage.delete(key: 'token');
                open(const LoginPage());
              }),
        ]),
        body: FutureBuilder(
          key: ValueKey(tab),
          future: rows,
          builder: (context, snap) {
            if (snap.connectionState != ConnectionState.done) {
              return const Center(child: CircularProgressIndicator());
            }
            if (snap.hasError) return Center(child: Text('${snap.error}'));
            return ListView(children: [for (final r in snap.data as List) tile(r)]);
          },
        ),
        bottomNavigationBar: NavigationBar(
          selectedIndex: tab,
          onDestinationSelected: (i) {
            tab = i;
            reload();
          },
          destinations: const [
            NavigationDestination(icon: Icon(Icons.build), label: 'Repairs'),
            NavigationDestination(icon: Icon(Icons.computer), label: 'Labs'),
          ],
        ),
      );
}
'@
[IO.File]::WriteAllText("$((Get-Location).Path)\lib\main.dart", $code, (New-Object Text.UTF8Encoding $false))
Pop-Location