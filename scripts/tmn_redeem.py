import os
import sys
import json
import re
from curl_cffi import requests


def extract_hash(voucher_hash):
    clean_hash = voucher_hash.strip()
    m = re.search(r"[?&]v=([a-zA-Z0-9_-]+)", clean_hash)
    if m:
        return m.group(1)
    m_path = re.search(r"/vouchers/([a-zA-Z0-9_-]+)", clean_hash)
    if m_path:
        return m_path.group(1)
    return clean_hash.split("#")[0].split("&")[0]


def is_cloudflare_html(status_code, raw_text):
    lower = raw_text.lower()
    return status_code == 403 or any(
        marker in lower
        for marker in ("cloudflare", "attention required", "cf-ray", "just a moment")
    )


def redeem_voucher(voucher_hash, mobile_number, cli_proxy=""):
    clean_mobile = "".join([c for c in mobile_number if c.isdigit()])
    if clean_mobile.startswith("66") and len(clean_mobile) == 11:
        clean_mobile = "0" + clean_mobile[2:]
    clean_hash = extract_hash(voucher_hash)

    url = f"https://gift.truemoney.com/campaign/vouchers/{clean_hash}/redeem"
    warm_url = f"https://gift.truemoney.com/campaign/?v={clean_hash}"

    proxy_url = (
        cli_proxy.strip()
        or os.environ.get("TMN_UPSTREAM_PROXY")
        or os.environ.get("TMN_PROXY")
        or ""
    ).strip()
    proxies = {"http": proxy_url, "https": proxy_url} if proxy_url else None

    headers = {
        "content-type": "application/json",
        "origin": "https://gift.truemoney.com",
        "referer": warm_url,
        "accept": "application/json",
        "accept-language": "th-TH,th;q=0.9,en;q=0.8",
    }
    payload = {
        "mobile": clean_mobile,
        "voucher_hash": clean_hash
    }

    last_error = None
    saw_cloudflare = False
    last_status = 0
    last_raw = ""

    for profile in ("chrome131", "chrome124", "chrome"):
        try:
            s = requests.Session(impersonate=profile)
            try:
                s.get(warm_url, timeout=6, proxies=proxies)
            except Exception:
                pass

            resp = s.post(url, json=payload, headers=headers, timeout=8, proxies=proxies)
            last_status = resp.status_code
            last_raw = (resp.text or "").strip()

            try:
                data = json.loads(last_raw)
            except Exception:
                if is_cloudflare_html(last_status, last_raw):
                    saw_cloudflare = True
                    continue
                continue

            status_info = data.get("status", {})
            code = status_info.get("code", "UNKNOWN")
            message = status_info.get("message", "")

            if code in ("SUCCESS", "SUCCESS_FOR_TOPUP"):
                voucher_data = data.get("data", {}).get("voucher", {})
                my_ticket = data.get("data", {}).get("my_ticket", {})
                owner = data.get("data", {}).get("owner_profile", {})

                amount_str = my_ticket.get("amount_baht")
                if amount_str is None or amount_str == "":
                    amount_str = voucher_data.get("amount_baht", "0.0")
                amount = float(amount_str)

                print(json.dumps({
                    "success": True,
                    "code": "SUCCESS",
                    "message_th": "รับซองของขวัญ TrueMoney สำเร็จสมบูรณ์",
                    "message_en": "TrueMoney gift voucher claimed successfully.",
                    "amount": amount,
                    "voucher_id": voucher_data.get("voucher_id", clean_hash),
                    "owner_name": owner.get("full_name", "ผู้ส่งซองของขวัญ"),
                    "redeemed_to": clean_mobile
                }, ensure_ascii=False))
                return

            thai_messages = {
                "VOUCHER_OUT_OF_STOCK": "ซองของขวัญนี้ถูกรับไปหมดแล้ว (ซองหมด)",
                "VOUCHER_NOT_FOUND": "ไม่พบซองของขวัญนี้ ลิงก์ไม่ถูกต้อง",
                "VOUCHER_I_NOT_EXIST": "ไม่พบซองของขวัญนี้ ลิงก์ไม่ถูกต้อง",
                "CAMPAIGN_NOT_FOUND": "ไม่พบซองของขวัญนี้ ลิงก์ไม่ถูกต้อง",
                "VOUCHER_EXPIRED": "ซองของขวัญนี้หมดอายุการใช้งานแล้ว (เกิน 72 ชั่วโมง)",
                "VOUCHER_IS_CLAIMED": "ซองของขวัญนี้ถูกรับไปแล้ว",
                "CONDITION_NOT_MET": "ไม่สามารถรับซองนี้ได้ (ไม่ตรงตามเงื่อนไขของซอง)",
                "CANNOT_GET_OWN_VOUCHER": "ไม่สามารถรับซองของขวัญของตนเองได้",
                "CANNOT_GET_MORE_ONE": "คุณได้รับเงินจากซองนี้ไปแล้ว ไม่สามารถรับซ้ำได้",
                "TARGET_USER_REDEEMED": "คุณได้รับเงินจากซองของขวัญนี้ไปแล้ว ไม่สามารถรับซ้ำได้",
                "TARGET_USER_NOT_FOUND": "เบอร์โทรศัพท์ผู้รับเงินไม่ถูกต้อง หรือยังไม่ได้ลงทะเบียน TrueMoney Wallet",
                "INTERNAL_ERROR": "ระบบ TrueMoney ขัดข้องชั่วคราว กรุณาลองใหม่อีกครั้ง",
                "MAINTENANCE": "ระบบ TrueMoney กำลังปิดปรับปรุงชั่วคราว",
            }
            print(json.dumps({
                "success": False,
                "code": code,
                "message_th": thai_messages.get(code, f"ไม่สามารถรับซองได้: {message}"),
                "message_en": message,
                "redeemed_to": clean_mobile
            }, ensure_ascii=False))
            return

        except Exception as e:
            last_error = str(e)
            continue

    if saw_cloudflare:
        print(json.dumps({
            "success": False,
            "code": "CLOUDFLARE_BLOCKED",
            "message_th": "ไม่สามารถเชื่อมต่อ TrueMoney ได้ชั่วคราว (ติดระบบป้องกัน Cloudflare)",
            "message_en": f"HTTP {last_status} Cloudflare challenge/block",
            "redeemed_to": clean_mobile
        }, ensure_ascii=False))
    elif last_raw:
        print(json.dumps({
            "success": False,
            "code": "UPSTREAM_PARSE_ERROR",
            "message_th": "ไม่สามารถอ่านข้อมูลผลการรับเงินจาก TrueMoney ได้",
            "message_en": f"HTTP {last_status}: {last_raw[:160]}",
            "redeemed_to": clean_mobile
        }, ensure_ascii=False))
    else:
        print(json.dumps({
            "success": False,
            "code": "NETWORK_ERROR",
            "message_th": f"ไม่สามารถเชื่อมต่อ TrueMoney Server ได้: {last_error or 'unknown'}",
            "message_en": last_error or "unknown",
            "redeemed_to": clean_mobile
        }, ensure_ascii=False))


if __name__ == "__main__":
    if len(sys.argv) < 3:
        print(json.dumps({"success": False, "code": "INVALID_PARAMS", "message_th": "พารามิเตอร์ไม่ครบถ้วน"}))
        sys.exit(1)
    proxy_arg = sys.argv[3] if len(sys.argv) >= 4 else ""
    redeem_voucher(sys.argv[1], sys.argv[2], proxy_arg)
