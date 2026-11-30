# KFinder App Website

![Build Status](https://img.shields.io/github/actions/workflow/status/robertwtucker/kfinderapp-site/ci.yml)
![License](https://img.shields.io/github/license/robertwtucker/kfinderapp-site)
![Open issues](https://img.shields.io/github/issues-raw/robertwtucker/kfinderapp-site)
![Open pull requests](https://img.shields.io/github/issues-pr-raw/robertwtucker/kfinderapp-site)

## Overview

This is the source repository for the website supporting the KFinder mobile
application. The live site can be viewed at [https://kfinderapp.com](https://kfinderapp.com).
It is a static site built with [Astro](https://astro.build) and
[Tailwind CSS](https://tailwindcss.com).

## Development

```bash
pnpm install
pnpm dev       # local dev server
pnpm build     # type check + static build to dist/
pnpm preview   # serve dist/ locally
pnpm lint
```

Pushes to `master` deploy automatically: GitHub Actions builds the site and syncs it
to a private S3 bucket behind CloudFront (see `CLAUDE.md` for the details). Minor
changes are generally applied directly to `master`. Larger, more complex changes are
undertaken in a feature-branch before being merged with a pull request.

## Roadmap

See the [open issues](https://github.com/robertwtucker/kfinderapp-site/issues) for a list of proposed features (and known issues).

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## Contact

Have a question or comment? Feel free to [open an issue](https://github.com/robertwtucker/kfinderapp-site/issues/new)
or [ask me on X](https://x.com/robertwtucker).
