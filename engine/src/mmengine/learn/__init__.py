"""Learning module: lessons made of ordered blocks, stored in Backblaze B2.

- ``blocks``  the lesson and block schema, validation and HTML sanitising
- ``store``   where lessons and media live (B2 under ``learn/``, or a local folder in tests)
- ``importers`` turn a Google Doc, PDF, Word file, Markdown or HTML into blocks
- ``admin``   the local-only admin panel server (http://127.0.0.1:8081)
"""
