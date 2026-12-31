# University of North Carolina · CThead

Source and attribution — **University of North Carolina**, University of North Carolina Volume Rendering Test Data Set. Acquired on a General Electric CT Scanner, courtesy of North Carolina Memorial Hospital. Bill Lorensen of General Electric reformatted the files hosted by Stanford.

The [Stanford volume data archive](https://graphics.stanford.edu/data/voldata/) identifies the UNC datasets as public domain. Give full credit to University of North Carolina. When redistributing, include the information file and announcement with the data.

The local copy was retrieved on 2026-12-17 in Asia/Shanghai. The host does not give it a semantic version. The archive reported a Last-Modified date of 2000-11-11 09:51:47 GMT. File and extracted-volume SHA-256 values are in [verify.py](verify.py).

| Original file | Bytes |
|---|---:|
| [CThead.tar.gz](https://graphics.stanford.edu/data/voldata/CThead.tar.gz) | 7,304,369 |
| [CThead.info](https://graphics.stanford.edu/data/voldata/CThead.info) | 411 |
| [Announcement](https://graphics.stanford.edu/data/voldata/Announcement) | 2,906 |

Run `python3 verify.py` offline. It checks all 113 original slices, reads `CThead.1` through `CThead.64` in numeric order, and converts each big-endian 16-bit word to little-endian. The result is one unsigned 16-bit array in C order with shape (64, 256, 256), containing 8,388,608 bytes. Use `python3 verify.py --output NEW_FILE` to create a headerless copy, or import `extract_volume()` to get the bytes without writing. Additional shifted or perturbed blocks made from these slices are derived from the same source.
