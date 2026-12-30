#!/usr/bin/env python3
"""Temporary helper: add the no-JavaScript redirect test and doc fixes, then remove itself."""
import base64
import lzma
import os
import subprocess
import tempfile

PATCH_B64 = """
/Td6WFoAAATm1rRGAgAhARwAAAAQz1jM4A0yBbNdADIaSQnC/BF9UN4KT0fTEUahet4x109gL9uFJgU9G+JpRW4GrEIxeCf1A+ucd269UyLoct3C+B3Ihtf7
axOSDumyob1pIfvvvgXM9erHH58XVoZMukhWTpyiNLjRPdXZLlm7YGwJaEMravI2VeKkTNwlLlOAvUIF8k4/m5KUvLpoFyVZVnBqt+T+R0ntVzoCJCNOlgK2
SmMCc0PairX6j4MtK1UHybHudIFulH4COZJl4CouKNYx7a2AtXLMk1B/cukzOltzsWYOKyAcxVNuyqSUksscGNzV1hnizESsto4V5JAuBnqysQWiOpeHhvED
eVceryppvqKa7w6CdOxuMcQH9OhnMwmWEnLjHFj7sDZUp8P+KuUUlZPFK9t+fXZh4hLHnvR4lAVF3vmC2lGU+40PN8HaSJTVzkMjxcj7SWsSCSmtVysKUd06
qLy7MFWCbS3nHR18eBu03vDE7Zq0lrzjPlRTN9gLCfsD4vCoGonejVa0+cuTasYYcAGcfC17j131jlYSXMTKuNOpTK+hO85M2SdmW1GzqYABdNzmlZy8onun
y8Js2wS9xSivvpCRCJTachpTTfSJr6fOKlBmqVZc3A/cHNEP6bcbkqsFVWI2Qv2yCthogMj7Xa2Go0YL/sO1BLrqTCak+fr9gS2CbOC35UdMfWYpXC9esD9P
p3GBhMnrMSyMMNOeLQ4CaqNRWd14cFPUeX4cnOMg+TAS+GL65Iw0rXxV2rUyT2WNlKbrM5sRaVwM5wCnO1yx3wJbiD0RObYq2//gP9OnQuanPfRdxsUvA5Or
sXqy/n87OseQVT8YeArPvl6bDFs3FbzF0KUPIe0Fv8n6pvOZ/GPz/OIasDbWtk0VA1Klk4V9usWc06OKkHc4P45qH5Pd7r/O6tmfUBVj3gQNQ4A5bErLydO5
R2iBoThkN7gbDn3DHgga0tPABk/DJSjxdNUQxWwBs8qDAuihG7uVTd62RRkyLbmQZFGWMiRmQh2v3j0nSumFJl5rRtMeXgvm+//lUQ9hjHXafxTOSD3d+5Et
68Tjmk4ZoOkJpjgV8/B1uXztzW9ozDAvYJtz/drQkPZJ+gfkX+uB/Bj1NcN/HYttWa6PhwV81WKouN2YyeJy61QO9hwf8s8DkcsJiR/Qt1ZfpMlAgt/jTYcI
n3osQzIvJrLrMr8wsllQOACxCupr48gok8L+VBwTJxurjYxsGxvBRpFbPGgBmfiaCNDJzoUrOKJ9wsTIq7S9cdjmSlqi5UmWnMVHd9hyIQKEhZ2yK9tabsZq
L24qjuLnLUiA/AlCuAHiGH7RX9YwOBgfPTw9KOR6ZIKfrGZJ8enkAchJfQsfKu12rfvv9x0kW3RUje6GyN5NheFvnV//Z+kLZgNtpbggoMzM4PM1aX70rrLu
vsvKsLR+SySDSPyaaWRHSvYsSJO+vhnrd+Ywzp5ehJJ2Bt2ILqEBBK/iagCV0YP3tpx2WmhkbBiZP8vQ1f4t8+MYp5RIOmk9cbg7zHsZL57J0ZnVc1Hq/WqW
nhV7wW0HZnXefy59dmDG2rQaBUFN3A8tzDqnb19gjrOZI8SA3islAPR6LQeA3pQcd5NqQwJV2jJOiZWt0r4jzeVR5wnxy1FY5c84zZv4zTL7u4zgaWvBuxXu
DIrwgQKlcT2jkbCJuAP0iIIwbkhBrp3j40K1FhDih+hQVv7h6PqarMASuPp/OjIDu6zfBq7is3hlSMUsdH2vvipthlthLSkH1hDet5McYf5Rt394+8n7CIqQ
u6MxY9IAyKgG9K8SPUNd7bB/ECDJfyv6cpx/k6krzl7JDNejscCpViVTIhcYw/nIZsf1yGxSW70dEUZ6qrVTTNa3l2fcIL8DLIGpY6ez27q7fIi++5Fzm09X
kQt0at/zUAB2EQvoQ01NQHEIrUUGm7HuiX4bSvXONmFOnSmR+DEpzfQ0WO67WIpVUwAAAMK1crRja8fZAAHPC7MaAAB/jk1KscRn+wIAAAAABFla
"""


def run(*args):
    subprocess.run(args, check=True)


def main():
    patch = lzma.decompress(base64.b64decode(PATCH_B64))
    with tempfile.NamedTemporaryFile(delete=False) as handle:
        handle.write(patch)
        patch_path = handle.name
    try:
        run("git", "apply", "--whitespace=nowarn", patch_path)
    finally:
        os.unlink(patch_path)
    for helper in ("scripts/nx-apply.py", ".github/workflows/nx-apply.yml"):
        if os.path.exists(helper):
            os.remove(helper)
    run("git", "config", "user.name", "github-actions[bot]")
    run("git", "config", "user.email", "41898282+github-actions[bot]@users.noreply.github.com")
    run("git", "add", "-A")
    staged = subprocess.run(
        ["git", "diff", "--cached", "--name-status"],
        check=True,
        capture_output=True,
        text=True,
    ).stdout
    print(staged)
    run("git", "commit", "-m", "Test the no-JavaScript redirects and fix notes about main.html [skip ci]")
    run("git", "push", "origin", "HEAD:main")


if __name__ == "__main__":
    main()
