nextflow.enable.types = true

enum Color { RED, GREEN }
record Sam { id: String }

process T {
    input:
    a: Path?
    b: Set<Path>
    c: Bag<Path>
    d: Iterable<Path>
    e: Bag<String>
    f: Set<String>
    g: Duration
    h: MemoryUnit
    j: Object
    k: Float
    l: Integer
    m: Number
    n: Channel<Path>
    o: Value<Path>
    p: Map<String,String>
    s: String?
    u: Color
    v: List<Map>
    w: Collection<Path>
    x: Sam
    y: Record
    aa: List<Path>
    ab: Bag<Sam>
    ac: Boolean?
    tuple(t1: Path, t2: String, t3: Bag<Path>)
    record(r1: Path, r2: Integer)

    output:
    o1 = 1
    o2 = 1.5
    o3 = true
    o4 = 'str'
    o5 = "g${k}"
    o6 = [1,2]
    o7 = [a:1]
    o8 = null
    o9 = file('x')
    o10 = files('x*')
    o11 = env('A')
    o12 = eval('b')
    o13 = stdout()
    o14 = a
    o15 = b
    o16 = l
    o17 = x
    o18 = k + 1
    o19: Path = file('p')
    o20: Set<Path> = files('q')
    o21: String? = null
    o22 = tuple(a, file('x'))
    o23 = record(a: a, b: 1)
    o24 = a.name
    o25 = file('x').text
    o26: Integer = 1
    o27: Sam = record(id: 'x')
    o28 = new Date()

    topic:
    'x' >> 'tp1'
    eval('y') >> 'tp2'
    a >> 'tp3'
    tuple(a, 1) >> 'tp4'
    record(p: a) >> 'tp5'

    script:
    "true"
}
