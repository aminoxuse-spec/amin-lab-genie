# winget manifest

Manifests for publishing Amin-Lab Genie to the [Windows Package Manager](https://learn.microsoft.com/windows/package-manager/)
community repository (`microsoft/winget-pkgs`). They are kept here so the
installer URL and SHA-256 travel with the version they describe.

```
manifests/a/AminLab/AminLabGenie/1.5.3/
├─ AminLab.AminLabGenie.yaml                 # version
├─ AminLab.AminLabGenie.installer.yaml       # URL + SHA-256 + Inno Setup metadata
└─ AminLab.AminLabGenie.locale.en-US.yaml    # name, publisher, description
```

## Install from a local manifest (before it is published upstream)

```powershell
winget install --manifest packaging\winget\AminLab.AminLabGenie.singleton.yaml
```

The single-file `AminLab.AminLabGenie.singleton.yaml` carries exactly the same
values as the three manifests and is the form `winget install` accepts from a
checkout.

## Validate

```powershell
winget validate --manifest packaging\winget\AminLab.AminLabGenie.singleton.yaml
winget validate --manifest packaging\winget\manifests\a\AminLab\AminLabGenie\1.5.3
```

The first command is the one that is verified locally (winget 1.29 reports
`La validation du manifeste a réussi`). Some winget client builds reject any
multi-file manifest — even a minimal three-file sample — with
`The multi file manifest is incomplete`; the folder command is still worth
running, and the authoritative check remains the `winget-pkgs` CI on the pull
request.

## Submit a new version

1. Build and publish the GitHub release, then copy the asset's SHA-256:
   `Get-FileHash installer\output\Amin-Lab-Genie-Setup-<version>.exe -Algorithm SHA256`.
2. Copy the previous version folder to `manifests/a/AminLab/AminLabGenie/<version>/`
   and update the three `PackageVersion` fields, `InstallerUrl`,
   `InstallerSha256`, `ReleaseDate` and `ReleaseNotesUrl`.
3. `winget validate --manifest <folder>` must pass.
4. Fork `microsoft/winget-pkgs`, add the folder at the same path, and open a PR.
   The PR title is `New version: AminLab.AminLabGenie version <version>`.

The `ProductCode` (`{7B1F3C2A-9D44-4B6E-9F27-1A6C0E7B5D31}_is1`) comes from the
`AppId` in `installer/Amin-Lab.iss`; it must not change between versions or
winget will treat each release as a different application.

Only the standard installer is listed. The Sale build
(`Amin-Lab-Genie-Sale-Setup-<version>.exe`) is the same application with a
different licence preset and is distributed separately.
