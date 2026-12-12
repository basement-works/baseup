---
title: Your first scheduled backup in five minutes
excerpt: Install Baseup, point it at a database, pick a target, and let it run every night. A quick tour of the whole setup.
date: 2026-12-12
lang: en
author:
  name: Basement Works
  role: Baseup team
draft: false
---

Baseup does one job: it copies your databases and folders somewhere safe on a schedule, then checks that the copy can be read. This guide covers the whole setup.

## 1. Install

Download the installer from the [releases page](https://github.com/basement-works/baseup/releases) and run it. Baseup runs on Windows 10 and 11, 64-bit. No account or sign-up is needed.

## 2. Add a source

Click **New job** and choose what to back up:

- **MySQL / MariaDB** or **PostgreSQL**: enter the host, user and password. New databases on that server are picked up automatically.
- **SQLite**: choose the database file.
- **Folders**: choose one or more folders, and add exclusions such as `node_modules` or `*.log`.

## 3. Pick a target

A backup on the same disk as the original won't survive that disk failing. Keep at least one copy somewhere else:

- a second drive or USB disk for fast restores,
- a **Network share (SMB)** on a NAS or another server,
- **SFTP**, **S3-compatible storage** (AWS, R2, B2, Wasabi, MinIO), **Google Drive** or **OneDrive** for an off-site copy.

> Mapped drives like `Z:` belong to your login, not to the background service. Add the share as a Network share target with its own username and password.

## 4. Set the schedule

Choose a time, or several times a day. Set how many copies to keep. Older backups are removed after each successful run.

## 5. Let it run

Turn on **Windows Service** in Settings so backups also run when nobody is logged in. Each run writes the archive, verifies it, and reports the result in the history list. Restore with one click, either into a fresh database or over the original with a safety copy first.

That's all. Check the history tomorrow morning.
