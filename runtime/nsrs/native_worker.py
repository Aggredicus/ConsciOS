"""Optional offline NSRS solver worker. Run only in an operator-provisioned sandbox."""
import hashlib
import importlib.metadata
import itertools
import json
import re
import sys

def require(ok):
    if not ok:
        raise ValueError("invalid or unsupported NSRS model")

def validate(p):
    def closed(o, keys):
        return isinstance(o, dict) and set(o) <= set(keys)
    def integer(x, limit):
        return type(x) is int and abs(x) <= limit
    def name(x):
        return isinstance(x, str) and re.fullmatch(r"[A-Za-z][A-Za-z0-9_]{0,31}", x) and x not in ("constructor", "prototype")
    require(closed(p, ("version","variables","constraints","objective")) and type(p.get("version")) is int and p["version"] == 1)
    vs, cs = p.get("variables"), p.get("constraints")
    require(isinstance(vs,list) and 1 <= len(vs) <= 64 and isinstance(cs,list) and len(cs) <= 128)
    names, ids = set(), set()
    for v in vs:
        require(closed(v,("name","min","max")) and name(v.get("name")) and v["name"] not in names and integer(v.get("min"),1000) and integer(v.get("max"),1000) and v["min"] <= v["max"])
        names.add(v["name"])
    def terms(t):
        return isinstance(t,dict) and bool(t) and set(t) <= names and all(integer(x,1000) for x in t.values())
    for c in cs:
        require(closed(c,("id","terms","op","rhs")) and name(c.get("id")) and c["id"] not in ids and terms(c.get("terms")) and c.get("op") in ("<=",">=","=") and integer(c.get("rhs"),64000000))
        ids.add(c["id"])
    o=p.get("objective")
    require(o is None or (closed(o,("sense","terms")) and o.get("sense") in ("min","max") and terms(o.get("terms"))))
    return p

def linear(terms, variables):
    return sum(w*variables[k] for k,w in terms.items())

def relation(a, op, b):
    if op=="=": return a==b
    if op=="<=": return a<=b
    return a>=b

def result(status, assignment=None, **extra):
    return dict(status=status, **({"assignment":assignment} if assignment is not None else {}), **extra)

def z3_backend(p):
    import z3
    s=z3.Solver()
    s.set(timeout=3000)
    vs={v["name"]:z3.Int("v_"+v["name"]) for v in p["variables"]}
    for v in p["variables"]:
        s.add(vs[v["name"]] >= v["min"], vs[v["name"]] <= v["max"])
    for c in p["constraints"]:
        s.assert_and_track(relation(linear(c["terms"],vs),c["op"],c["rhs"]),z3.Bool("c_"+c["id"]))
    status=s.check()
    if status==z3.unsat:
        return result("unsat",core=[str(c)[2:] for c in s.unsat_core()],coreIncludesImplicitDomains=True)
    if status!=z3.sat:
        return result("unknown")
    m=s.model()
    return result("sat",{k:m.eval(v,model_completion=True).as_long() for k,v in vs.items()},objectiveOptimized=False)

def pysat_backend(p):
    from pysat.solvers import Solver
    from pysat.card import CardEnc, EncType
    if any(v["min"] < 0 or v["max"] > 1 for v in p["variables"]):
        return result("unknown",reason="boolean-domains-required")
    ids={v["name"]:i+1 for i,v in enumerate(p["variables"])}
    selectors={c["id"]:len(ids)+i+1 for i,c in enumerate(p["constraints"])}
    top=len(ids)+len(selectors)
    clauses=[[i,-i] for i in range(1,top+1)]
    clauses.extend([ids[v["name"]] if v["min"] else -ids[v["name"]]] for v in p["variables"] if v["min"]==v["max"])
    for c in p["constraints"]:
        terms={k:w for k,w in c["terms"].items() if w}
        group=[]
        if all(abs(w)==1 for w in terms.values()):
            lits=[ids[k] if w>0 else -ids[k] for k,w in terms.items()]
            bound=c["rhs"]+sum(w<0 for w in terms.values())
            relations=("<=",">=") if c["op"]=="=" else (c["op"],)
            for op in relations:
                impossible=(op=="<=" and bound<0) or (op==">=" and bound>len(lits))
                trivial=(op=="<=" and bound>=len(lits)) or (op==">=" and bound<=0)
                if impossible:
                    group.append([])
                elif not trivial:
                    encode=CardEnc.atmost if op=="<=" else CardEnc.atleast
                    enc=encode(lits=lits,bound=bound,top_id=top,encoding=EncType.seqcounter)
                    top=max(top,enc.nv)
                    group.extend(enc.clauses)
        else:
            keys=list(terms)
            if len(keys)>12 or len(clauses)+2**len(keys)>50000:
                return result("unknown",reason="CNF-expansion-cap")
            for bits in itertools.product((0,1),repeat=len(keys)):
                a=dict(zip(keys,bits))
                if not relation(linear(terms,a),c["op"],c["rhs"]):
                    group.append([-ids[k] if a[k] else ids[k] for k in keys])
        if len(clauses)+len(group)>50000 or top>50000:
            return result("unknown",reason="CNF-expansion-cap")
        clauses.extend([-selectors[c["id"]],*clause] for clause in group)
    with Solver(name="g3",bootstrap_with=clauses) as s:
        s.conf_budget(100000)
        status=s.solve_limited(assumptions=list(selectors.values()))
        if status is None: return result("unknown")
        if not status:
            core=set(s.get_core() or [])
            return result("unsat",core=[k for k,v in selectors.items() if v in core],coreIncludesImplicitDomains=True)
        positive=set(x for x in s.get_model() if x>0)
        return result("sat",{k:int(i in positive) for k,i in ids.items()},objectiveOptimized=False)

def ortools_backend(p):
    from ortools.sat.python import cp_model
    m=cp_model.CpModel()
    vs={v["name"]:m.new_int_var(v["min"],v["max"],"v_"+v["name"]) for v in p["variables"]}
    for c in p["constraints"]:
        m.add(relation(linear(c["terms"],vs),c["op"],c["rhs"]))
    o=p.get("objective")
    if o:
        (m.maximize if o["sense"]=="max" else m.minimize)(linear(o["terms"],vs))
    s=cp_model.CpSolver()
    s.parameters.max_time_in_seconds=3.0
    s.parameters.num_search_workers=1
    s.parameters.random_seed=0
    status=s.solve(m)
    if status==cp_model.INFEASIBLE: return result("unsat")
    if status not in (cp_model.OPTIMAL,cp_model.FEASIBLE): return result("unknown")
    return result("optimal" if o and status==cp_model.OPTIMAL else "sat",{k:s.value(v) for k,v in vs.items()})

def minizinc_source(p):
    def lin(t): return " + ".join("(%d * v_%s)"%(w,k) for k,w in t.items())
    lines=["var %d..%d: v_%s;"%(v["min"],v["max"],v["name"]) for v in p["variables"]]
    lines.extend("constraint (%s) %s %d;"%(lin(c["terms"]),c["op"],c["rhs"]) for c in p["constraints"])
    o=p.get("objective")
    lines.append("solve %s %s;"%("maximize" if o["sense"]=="max" else "minimize",lin(o["terms"])) if o else "solve satisfy;")
    return "\n".join(lines)+"\n"

def minizinc_backend(p):
    import minizinc
    from datetime import timedelta
    m=minizinc.Model()
    m.add_string(minizinc_source(p))
    r=minizinc.Instance(minizinc.Solver.lookup("gecode"),m).solve(timeout=timedelta(seconds=3))
    status=r.status.name
    if status=="UNSATISFIABLE": return result("unsat")
    if status not in ("SATISFIED","OPTIMAL_SOLUTION"): return result("unknown")
    return result("optimal" if p.get("objective") and status=="OPTIMAL_SOLUTION" else "sat",{v["name"]:int(r["v_"+v["name"]]) for v in p["variables"]})

BACKENDS={"z3":(z3_backend,"z3-solver"),"pysat":(pysat_backend,"python-sat"),"ortools":(ortools_backend,"ortools"),"minizinc":(minizinc_backend,"minizinc")}

def run(backend,p):
    validate(p)
    require(backend in BACKENDS)
    f,pkg=BACKENDS[backend]
    digest=hashlib.sha256(json.dumps(p,sort_keys=True,separators=(",",":")).encode()).hexdigest()
    version=None
    try:
        version=importlib.metadata.version(pkg)
        r=f(p)
    except (ImportError,importlib.metadata.PackageNotFoundError):
        r=result("unavailable",reason="optional-dependency-not-installed")
    except Exception:
        r=result("error",reason="native-backend-failure")
    a=r.get("assignment")
    if a is not None:
        require(set(a)=={v["name"] for v in p["variables"]} and all(type(a[v["name"]]) is int and v["min"]<=a[v["name"]]<=v["max"] for v in p["variables"]) and all(relation(linear(c["terms"],a),c["op"],c["rhs"]) for c in p["constraints"]))
        r["objective"]=linear(p["objective"]["terms"],a) if p.get("objective") else None
    return dict(r,backend=backend,packageVersion=version,problemSha256=digest,mode="shadow",executionAuthority=False)

def reject_duplicate(pairs):
    d={}
    for k,v in pairs:
        if k in d: raise ValueError("duplicate key")
        d[k]=v
    return d

if __name__=="__main__":
    try:
        require(len(sys.argv)==2)
        data=sys.stdin.buffer.read(262145)
        require(len(data)<=262144)
        p=json.loads(data,object_pairs_hook=reject_duplicate)
        print(json.dumps(run(sys.argv[1],p),allow_nan=False,separators=(",",":")))
    except Exception:
        print(json.dumps(result("error",reason="invalid-request-or-result",mode="shadow",executionAuthority=False)))
        sys.exit(2)
