# Disco House Club (Jekyll)

This is the site as a Jekyll project, ready for GitHub Pages. GitHub builds it for you; you never install anything.

## Publishing

1. Create a **public** repository named `YOUR-USERNAME.github.io` (this makes the site live at the root address, which the links expect).
2. Upload everything in this folder to the repository (keep the folder structure).
3. In the repository, go to **Settings → Pages**, choose **Deploy from a branch**, branch `main`, folder `/ (root)`.
4. The site goes live a minute or two after each change.

## Adding a post

1. Copy `templates/new-post-template.md` into `_posts/`.
2. Rename it `YYYY-MM-DD-your-post-title.md`, for example `2026-12-10-new-release-news.md`. The part after the date becomes the page address (`your-post-title.html`).
3. Fill in the top section (between the `---` lines): title, date, section (`News` or `Features`), standfirst, description and thumb style.
4. Write the post below the top section. Plain Markdown works: paragraphs, `### headings`, `**bold**`, links.
5. Commit the file. The post's page, the News or Features list and the home page update automatically.

Put images in the `images/` folder and refer to them as `images/your-file.jpg`. For the card and hero image, set `thumb_style` to `background-image:url(images/your-file.jpg);`.

**Note:** anything committed to the repository is public, so write drafts on your computer and add them to `_posts/` when they're ready.

## Changing the design

- `styles.css`: colours, fonts and layout.
- `_layouts/`: the page and post templates.
- `_includes/header.html` and `footer.html`: the navigation and footer.
- `index.html`: the home page.

## Not tested

This was built without running Jekyll, because the build tools couldn't be installed in the environment it was made in. If GitHub's build reports an error, check the **Actions** tab of the repository for the message and tell me what it says.
