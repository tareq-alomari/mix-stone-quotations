# Changelog

## [1.1.0] - 2026-12-02

### Changed

- Restored the production letterhead, logo, stamp, signature, and default business data (customer, bank accounts, tax number, sales rep) on the live site, per owner request.
- Updated the README to state that the public repository and site now contain production assets.

### Security

- The public deployment now exposes real business assets. Move to authenticated private hosting if this is not intended.

## [1.0.0] - 2026-12-02

### Added

- Initial public release of the Mix Stone quotation and payment-request system.
- GitHub Pages deployment workflow and static hosting configuration for Cloudflare Pages and Docker/Nginx.
- Security headers, Content-Security-Policy, and `noindex` directives.

### Changed

- Replaced the sample customer, bank details, tax number, signature, stamp, and background image with demo placeholders for public hosting.
