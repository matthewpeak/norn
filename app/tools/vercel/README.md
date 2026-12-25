# Putting the site on Vercel

Needs Node and a free Vercel account. In Terminal, go to this folder first.

## First time

    npx vercel@69.10.0 login
    npx vercel@69.10.0 link

`link` asks for a project name. It becomes the web address: `family-site` gives family-site.vercel.app if that is free.

    npx vercel@69.10.0 env add SITE_PASSWORD --environment production --sensitive
    npx vercel@69.10.0 --prod

The first asks for the password. The second publishes and prints the address. The key that signs people in is made for you, in `session-key.js`. It stays on the server.

Check it: `curl -sI https://YOUR-ADDRESS/data.json | head -1` should say 401. If it says 503, the password is missing or empty: set it and publish again. If it says 200, the password is not working: find out why before you share the address.

## From GitHub instead

Put this folder in a private repository of your own account, and import it at vercel.com/new. Before you press Deploy, add an environment variable named `SITE_PASSWORD` with the password as its value. After that, every push puts the new version online.

## Your own address

    npx vercel@69.10.0 domains add family.example.com family-site

Vercel then says which DNS record to add where you bought the domain.

## Publish a later version

Put the new folder in place of the old one, go into it, and run:

    npx vercel@69.10.0 link
    npx vercel@69.10.0 --prod

In `link`, choose the project you already have. The password and address stay as they are.

## Change the password

    npx vercel@69.10.0 env update SITE_PASSWORD --environment production
    npx vercel@69.10.0 --prod
