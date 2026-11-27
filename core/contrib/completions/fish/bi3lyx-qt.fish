# Disable files from being included in completions by default
complete --command bi3lyx-qt --no-files
complete --command bi3lyx-gui --no-files

# Extract options
function __fish_bi3lyx_qt_get_options
    argparse 'nofiles' -- $argv
    set --local cmd (commandline -opc)[1]
    set --local options

    if set -q _flag_nofiles
        set --append options ($cmd -help-debug | string match -r '^  -.*' | string replace -r '  -' '-' | string replace -r '=.*' '=' | string match --invert -r '^.*=$')
    else
        set --append options ($cmd -help-debug | string match -r '^  -.*' | string replace -r '  -' '-' | string replace -r '=.*' '=' | string match -r '^.*=$')
    end

    for option in $options
        echo $option
    end
end


# Add options with file completion
complete \
    --command bi3lyx-qt \
    --arguments "(__fish_bi3lyx_qt_get_options)"
# Enable file completions only if the commandline now contains a `*.=` style option
complete -c bi3lyx-qt \
    --condition 'string match --regex -- ".*=" (commandline -pt)' \
    --force-files
complete -c bi3lyx-gui \
    --condition 'string match --regex -- ".*=" (commandline -pt)' \
    --force-files

# Add options without file completion
complete \
    --command bi3lyx-qt \
    --arguments "(__fish_bi3lyx_qt_get_options --nofiles)"
complete \
    --command bi3lyx-gui \
    --arguments "(__fish_bi3lyx_qt_get_options)"
complete \
    --command bi3lyx-gui \
    --arguments "(__fish_bi3lyx_qt_get_options --nofiles)"

