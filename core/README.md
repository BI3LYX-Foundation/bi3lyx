BI3LYX Core
===========

BI3LYX Core is an independent blockchain project based on Bitcoin Core 32.1.
The upstream code provenance, copyrights, and license attributions are
preserved.

What is BI3LYX Core?
---------------------

BI3LYX Core connects to BI3LYX Mainnet to download and validate blocks and
transactions. It also includes a wallet and graphical user interface, which
can be optionally built.

Technical documentation is available in the [doc folder](/doc).
For the independently verified build and protocol snapshot, see
[BI3LYX Core: independent build and verification](doc/bi3lyx-independent-build.md).

License
-------

The upstream Bitcoin Core source is distributed under the MIT license and
attributions preserved in [COPYING](COPYING). The rights status of original
BI3LYX additions has not been established independently. See
[LICENSE-STATUS.md](LICENSE-STATUS.md) before asserting an organization-wide
license or copyright.

Development and Testing
-----------------------

BI3LYX Core is maintained independently. Bitcoin Core links and references in
the inherited technical documentation describe the upstream project, not
BI3LYX release or contribution channels.

Build instructions are available in [doc/build-*.md](doc). Contribution
guidance is in [CONTRIBUTING.md](CONTRIBUTING.md), and developer notes are in
[doc/developer-notes.md](doc/developer-notes.md).

For the current independent Core build procedure, toolchain notes, and
verification limits, see
[BI3LYX independent build and verification](doc/bi3lyx-independent-build.md).

Testing
-------

Testing and code review are essential for this security-critical project;
mistakes can cause users to lose funds.

### Automated Testing

Developers are strongly encouraged to write [unit tests](src/test/README.md) for new code, and to
submit new unit tests for old code. Unit tests can be compiled and run
(assuming they weren't disabled during the generation of the build system) with: `ctest`. Further details on running
and extending unit tests can be found in [/src/test/README.md](/src/test/README.md).

There are also [regression and integration tests](/test), written
in Python.
These tests can be run (if the [test dependencies](/test) are installed) with: `build/test/functional/test_runner.py`
(assuming `build` is your build directory).

The CI (Continuous Integration) systems make sure that every pull request is tested on Windows, Linux, and macOS.
The CI must pass on all commits before merge to avoid unrelated CI failures on new pull requests.

### Manual Quality Assurance (QA) Testing

Changes should be tested by somebody other than the developer who wrote the
code. This is especially important for large or high-risk changes. It is useful
to add a test plan to the pull request description if testing the changes is
not straightforward.

Translations
------------

The translation catalogs currently include upstream Bitcoin Core translations.
The Transifex page below is an upstream resource, not a BI3LYX translation
submission channel.

Translations are periodically pulled from Transifex and merged into the git repository. See the
[translation process](doc/translation_process.md) for details on how this works.

**Important**: We do not accept translation changes as GitHub pull requests because the next
pull from Transifex would automatically overwrite them again.
