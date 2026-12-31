import sys
sys.dont_write_bytecode = True
from host import main

if __name__ == '__main__':
    sys.exit(main(['cost', *sys.argv[1:]]))
