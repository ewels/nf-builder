nextflow.enable.types = true

enum Kind {
    SINGLE,
    PAIRED
}

record Sample {
    name: String
    kind: Kind?
    lanes: Integer
}

def greet(name: String?, excited: Boolean?) -> String? {
    excited ? "Hello, ${name}!" : "Hello, ${name}."
}

def shout(text: String) -> String {
    text.toUpperCase()
}

def whisper(text: String) -> String {
    text.toLowerCase()
}
