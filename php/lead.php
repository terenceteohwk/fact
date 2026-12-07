<?php
// Lead form endpoint for standard PHP hosting (PHP 7.4 or newer, with the curl extension).
// Receives { firstName, email, company } from the page and adds the contact to ActiveCampaign.
// Settings live in lead-config.php next to this file (copy lead-config.sample.php and fill it in).
// Contact details go from the visitor's browser to your server to ActiveCampaign only.

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header('X-Robots-Tag: noindex');

function respond($code, $body) {
    http_response_code($code);
    echo json_encode($body);
    exit;
}

function cfg($key) {
    static $file = null;
    if ($file === null) {
        $path = __DIR__ . '/lead-config.php';
        $file = is_file($path) ? (array) include $path : array();
    }
    $v = isset($file[$key]) ? $file[$key] : getenv($key);
    return is_string($v) ? trim($v) : '';
}

// Only needed if the page and this file are on different domains
$origin = cfg('ALLOWED_ORIGIN');
if ($origin !== '') {
    header('Access-Control-Allow-Origin: ' . $origin);
    header('Access-Control-Allow-Headers: Content-Type');
    header('Access-Control-Allow-Methods: POST, OPTIONS');
}
$method = isset($_SERVER['REQUEST_METHOD']) ? $_SERVER['REQUEST_METHOD'] : '';
if ($method === 'OPTIONS') respond(204, new stdClass());
if ($method !== 'POST') respond(405, array('ok' => false));
if (cfg('AC_API_URL') === '' || cfg('AC_API_KEY') === '' || !function_exists('curl_init')) {
    error_log('lead: not configured (check lead-config.php and the PHP curl extension)');
    respond(500, array('ok' => false, 'error' => 'not configured'));
}

// Light rate limit: 8 submissions a minute per address
$ip = isset($_SERVER['REMOTE_ADDR']) ? $_SERVER['REMOTE_ADDR'] : '';
$rl = sys_get_temp_dir() . '/fact-lead-' . md5($ip) . '.json';
$fh = @fopen($rl, 'c+');
if ($fh && flock($fh, LOCK_EX)) {
    $now = time();
    $hits = json_decode((string) stream_get_contents($fh), true);
    $hits = array_values(array_filter(is_array($hits) ? $hits : array(), function ($t) use ($now) { return $now - $t < 60; }));
    $hits[] = $now;
    ftruncate($fh, 0); rewind($fh); fwrite($fh, json_encode($hits));
    flock($fh, LOCK_UN); fclose($fh);
    if (count($hits) > 8) respond(429, array('ok' => false));
}

$raw = file_get_contents('php://input', false, null, 0, 10001);
if ($raw === false || strlen($raw) > 10000) respond(400, array('ok' => false));
$body = json_decode($raw, true);
if (!is_array($body)) respond(400, array('ok' => false));

if (!empty($body['company'])) respond(200, array('ok' => true)); // honeypot: pretend success, store nothing

$firstName = trim(isset($body['firstName']) ? (string) $body['firstName'] : '');
$firstName = function_exists('mb_substr') ? mb_substr($firstName, 0, 80) : substr($firstName, 0, 80);
$email = strtolower(substr(trim(isset($body['email']) ? (string) $body['email'] : ''), 0, 254));
if ($firstName === '' || !preg_match('/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/', $email)) respond(400, array('ok' => false, 'error' => 'invalid'));

function ac($path, $payload) {
    $ch = curl_init(rtrim(cfg('AC_API_URL'), '/') . '/api/3' . $path);
    curl_setopt_array($ch, array(
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => json_encode($payload),
        CURLOPT_HTTPHEADER => array('Api-Token: ' . cfg('AC_API_KEY'), 'Content-Type: application/json', 'Accept: application/json'),
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 8,
        CURLOPT_CONNECTTIMEOUT => 4,
    ));
    $res = curl_exec($ch);
    $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    if ($res === false || $code < 200 || $code >= 300) throw new RuntimeException('ActiveCampaign ' . $path . ' responded ' . $code);
    $json = json_decode($res, true);
    return is_array($json) ? $json : array();
}

try {
    $sync = ac('/contact/sync', array('contact' => array('email' => $email, 'firstName' => $firstName)));
    $id = isset($sync['contact']['id']) ? $sync['contact']['id'] : null;
    if (!$id) throw new RuntimeException('no contact id');
    // The contact is saved at this point. A list or tag hiccup is logged but must not stop the visitor from unlocking.
    if (cfg('AC_LIST_ID') !== '') {
        try { ac('/contactLists', array('contactList' => array('list' => (int) cfg('AC_LIST_ID'), 'contact' => (int) $id, 'status' => 1))); }
        catch (Exception $e) { error_log('lead list: ' . $e->getMessage()); }
    }
    if (cfg('AC_TAG_ID') !== '') {
        try { ac('/contactTags', array('contactTag' => array('contact' => (int) $id, 'tag' => (int) cfg('AC_TAG_ID')))); }
        catch (Exception $e) { error_log('lead tag: ' . $e->getMessage()); }
    }
    respond(200, array('ok' => true));
} catch (Exception $e) {
    error_log('lead error: ' . $e->getMessage()); // never includes the email address
    respond(502, array('ok' => false));
}
