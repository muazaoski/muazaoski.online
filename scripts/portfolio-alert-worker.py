"""Run on the DownloadJe PC using its Python environment and a private poll key."""

import json
import sys
import time
from pathlib import Path
from urllib.request import Request, urlopen


def radar_request(key, route, method="GET"):
    request = Request(
        f"https://frog.muazaoski.site/api/radar/portfolio-poll/{route}",
        headers={"Authorization": f"Bearer {key}"},
        method=method,
    )
    with urlopen(request, timeout=10) as response:
        return json.load(response)


def format_stats(stats):
    today, total = stats["today"], stats["total"]
    return (
        f"Portfolio survey · {stats['day']} (Malaysia time)\n\n"
        f"Today\nTalent : {today['talent']}\nUser : {today['user']}\n\n"
        f"All-time\nTalent : {total['talent']}\nUser : {total['user']}"
    )


def deliver(key, receipt, send, recipient):
    for alert in radar_request(key, "pending")["alerts"]:
        previous = receipt.read_text().strip() if receipt.exists() else ""
        if previous != alert["id"]:
            message = (
                "🔔 Talent Acquisition just visited ur portfolio boz\n\n"
                f"Talent : {alert['talent']}\nUser : {alert['user']}\n\n"
                f"{alert['day']} · Malaysia time"
            )
            if not send(recipient, message):
                return
            temporary = receipt.with_suffix(".tmp")
            temporary.write_text(alert["id"], encoding="utf-8")
            temporary.replace(receipt)
        radar_request(key, f"ack/{alert['id']}", "POST")


def main():
    bot_dir = Path(sys.argv[1]).resolve()
    key_file = Path(sys.argv[2]).resolve()
    key = key_file.read_text().strip()
    if "--stats" in sys.argv[3:]:
        sys.stdout.buffer.write(format_stats(radar_request(key, "stats")).encode("utf-8"))
        return
    sys.path.insert(0, str(bot_dir))
    from config import ADMIN_ID
    from core.telegram import send_telegram_message

    receipt = key_file.with_name("portfolio-poll-receipt")
    while True:
        try:
            deliver(key, receipt, send_telegram_message, ADMIN_ID)
        except (OSError, ValueError, KeyError) as error:
            print(f"Portfolio alert retry: {type(error).__name__}", flush=True)
        time.sleep(15)


if __name__ == "__main__":
    main()
